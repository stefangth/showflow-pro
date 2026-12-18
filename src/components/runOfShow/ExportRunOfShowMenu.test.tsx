import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { resolveColumns } from "@/lib/runOfShow/columns";
import { ExportRunOfShowMenu, type ExportRunOfShowProps } from "./ExportRunOfShowMenu";

vi.mock("@/lib/runOfShow/exportCsv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/runOfShow/exportCsv")>()),
  downloadBlob: vi.fn(),
}));
vi.mock("@/lib/runOfShow/pdf/renderRunOfShowPdf", () => ({ renderRunOfShowPdf: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { downloadBlob } from "@/lib/runOfShow/exportCsv";
import { renderRunOfShowPdf } from "@/lib/runOfShow/pdf/renderRunOfShowPdf";
import { toast } from "sonner";

// These tests render without an auth provider: the workspace type falls back to production.
vi.mock("@/hooks/useOrgKind", () => ({ useOrgKind: () => "production" }));

const rows: RunOfShowViewRow[] = [
  {
    id: "r1",
    kind: "item",
    title: "Opening",
    durationSeconds: 300,
    startClock: "20:00",
    offsetSeconds: 0,
    timed: true,
    cells: { audio: "Mic 1", secret: "crew only" },
    artists: [{ artistId: "a1", name: "Ana", stillBooked: true }],
  },
];

const props: ExportRunOfShowProps = {
  showTitle: "Gala",
  dateIso: "2026-12-15",
  venue: "Tempodrom",
  session: 2,
  anchor: "21:30:00",
  multipleSessions: true,
  view: { rows, totalSeconds: 300, delta: { deltaSeconds: -300, state: "under" } },
  columns: resolveColumns(
    {
      columns: [
        { key: "audio", label: "Audio", width: 160, visible: true },
        { key: "secret", label: "Secret", width: 160, visible: false },
      ],
      builtin_columns: {},
      column_order: [],
    },
    { time: "Time", duration: "Length", title: "Title", artists: "Artists" },
    true,
  ),
};

function openMenu() {
  const trigger = screen.getByRole("button", { name: "Export" });
  fireEvent.keyDown(trigger, { key: "Enter" });
}

// jsdom's Blob has no text() or arrayBuffer(); FileReader is what it supports.
function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function readBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe("ExportRunOfShowMenu", () => {
  beforeEach(() => vi.resetAllMocks());

  it("downloads a CSV of the visible columns, named after the date, show and session", async () => {
    renderWithProviders(<ExportRunOfShowMenu {...props} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "CSV for spreadsheets" }));

    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0];
    expect(name).toBe("run-of-show-2026-12-15-gala-s2.csv");
    const csv = await readBlob(blob);
    expect(csv).toContain("Type,Time,Length,Timed,Title,Artists,Audio");
    expect(csv).toContain("Item,20:00,5:00,yes,Opening,Ana,Mic 1");
    expect(csv).not.toContain("crew only");
  });

  it("renders the PDF with the header lines and downloads it", async () => {
    vi.mocked(renderRunOfShowPdf).mockResolvedValue(new Blob(["%PDF-"]));
    renderWithProviders(<ExportRunOfShowMenu {...props} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));

    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe("run-of-show-2026-12-15-gala-s2.pdf");
    const input = vi.mocked(renderRunOfShowPdf).mock.calls[0][0];
    expect(input.showTitle).toBe("Gala");
    expect(input.subtitle).toContain("Tempodrom");
    expect(input.subtitle).toContain("Session 2, starting at 21:30");
    expect(input.totalLine).toBe("Total 5:00 · 5:00 under plan");
    expect(input.pageLabel(1, 3)).toBe("Page 1 of 3");
    expect(input.columns).toBe(props.columns);
    expect(input.notTimedLabel).toBe("Not timed");
  });

  it("adds the not timed count to the PDF total line and no to the CSV", async () => {
    vi.mocked(renderRunOfShowPdf).mockResolvedValue(new Blob(["%PDF-"]));
    const left = { ...rows[0], id: "r0", title: "Walk in", durationSeconds: 1800, timed: false };
    const view = { rows: [left, ...rows], totalSeconds: 300, untimedCount: 1, delta: null };
    renderWithProviders(<ExportRunOfShowMenu {...props} view={view} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(vi.mocked(renderRunOfShowPdf).mock.calls[0][0].totalLine).toBe(
      "Total 5:00 · No planned length · 1 row not timed",
    );

    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "CSV for spreadsheets" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2));
    const csv = await readBlob(vi.mocked(downloadBlob).mock.calls[1][0]);
    expect(csv).toContain("Item,20:00,30:00,no,Walk in");
  });

  it("says times count from the start when the date has no session time", async () => {
    vi.mocked(renderRunOfShowPdf).mockResolvedValue(new Blob(["%PDF-"]));
    renderWithProviders(<ExportRunOfShowMenu {...props} anchor={null} session={null} multipleSessions={false} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));

    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe("run-of-show-2026-12-15-gala.pdf");
    expect(vi.mocked(renderRunOfShowPdf).mock.calls[0][0].subtitle).toContain("count from the start");
  });

  it("shows an error toast when the PDF cannot be built", async () => {
    vi.mocked(renderRunOfShowPdf).mockRejectedValue(new Error("boom"));
    renderWithProviders(<ExportRunOfShowMenu {...props} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("The export could not be created. Try again."));
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Export" })).not.toBeDisabled();
  });

  it("writes a German CSV with semicolons, a byte order mark and a German file name", async () => {
    localStorage.setItem("showflow.lang.v1", "de");
    try {
      // Column headers come with the columns, resolved by the caller in the viewer's language.
      const columns = props.columns.map((c) =>
        c.kind === "time" ? { ...c, label: "Zeit" } : c.kind === "duration" ? { ...c, label: "Länge" } : c.kind === "title" ? { ...c, label: "Titel" } : c,
      );
      renderWithProviders(<ExportRunOfShowMenu {...props} columns={columns} />);
      fireEvent.keyDown(await screen.findByRole("button", { name: "Exportieren" }), { key: "Enter" });
      fireEvent.click(await screen.findByRole("menuitem", { name: "CSV für Tabellen" }));
      const [blob, name] = vi.mocked(downloadBlob).mock.calls[0];
      expect(name).toBe("ablaufplan-2026-12-15-gala-s2.csv");
      const bytes = await readBytes(blob);
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const csv = new TextDecoder().decode(bytes);
      expect(csv).toContain("Art;Zeit;Länge;Gezählt;Titel");
      expect(csv).toContain("Punkt;20:00;5:00;ja;Opening;Ana;Mic 1");
    } finally {
      localStorage.removeItem("showflow.lang.v1");
      await i18n.changeLanguage("en");
    }
  });
});
