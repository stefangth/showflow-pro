import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { ActualRow, ActualRun, ActualSummary } from "@/lib/runOfShow/actuals";
import { ExportActualsMenu, type ExportActualsMenuProps } from "./ExportActualsMenu";

vi.mock("@/lib/runOfShow/exportCsv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/runOfShow/exportCsv")>()),
  downloadBlob: vi.fn(),
}));
vi.mock("@/lib/runOfShow/pdf/renderRunOfShowActualsPdf", () => ({ renderRunOfShowActualsPdf: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { downloadBlob } from "@/lib/runOfShow/exportCsv";
import { renderRunOfShowActualsPdf } from "@/lib/runOfShow/pdf/renderRunOfShowActualsPdf";
import { toast } from "sonner";

// These tests render without an auth provider: the workspace type falls back to production.
vi.mock("@/hooks/useOrgKind", () => ({ useOrgKind: () => "production" }));

const T0 = Date.parse("2026-12-19T18:30:00Z");
const rows: ActualRow[] = [
  {
    kind: "item", key: "a", title: "Opening", removed: false, played: true, skipped: false, plannedStartMs: T0,
    actualStartMs: T0 + 65_000, plannedSeconds: 900, actualSeconds: 940, diffSeconds: 40, tone: "waiting",
    earlyShare: 0, lateShare: 0.5,
  },
];
const run: ActualRun = { runId: "r", kind: "show", startedAt: new Date(T0 + 65_000).toISOString(), endedAt: new Date(T0 + 8_232_000).toISOString(), entries: [] };
const summary: ActualSummary = {
  startedMs: T0 + 65_000, plannedStartMs: T0, endedMs: T0 + 8_232_000, plannedEndMs: T0 + 8_100_000,
  lengthSeconds: 8167, plannedLengthSeconds: 8100, longest: null, overCount: 1, skippedCount: 0,
};
const props: ExportActualsMenuProps = {
  showTitle: "Gala", dateIso: "2026-12-19", venue: "Tempodrom", run, rows, summary, zone: "Europe/Berlin", calledBy: "called by Anna K.",
};

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}
const openMenu = () =>
  fireEvent.keyDown(screen.getByRole("button", { name: "Export with actual times" }), { key: "Enter" });

describe("ExportActualsMenu", () => {
  beforeEach(() => vi.resetAllMocks());

  it("downloads the CSV named with -actual", async () => {
    renderWithProviders(<ExportActualsMenu {...props} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "CSV for spreadsheets" }));
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0];
    expect(name).toBe("run-of-show-2026-12-19-gala-actual.csv");
    const text = await readBlob(blob);
    expect(text).toContain("Planned start,Actual start");
    expect(text).toContain("Item,Opening,19:30,19:31:05,15:00,15:40,+0:40");
  });

  it("adds the start time when another kept run started the same day, so a same-day rehearsal and the show do not share a name", async () => {
    renderWithProviders(<ExportActualsMenu {...props} sharesDay />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "CSV for spreadsheets" }));
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe("run-of-show-2026-12-19-gala-1931-actual.csv");
  });

  it("loads the PDF renderer on first use and downloads the PDF", async () => {
    const pdf = new Blob(["%PDF-"], { type: "application/pdf" });
    vi.mocked(renderRunOfShowActualsPdf).mockResolvedValue(pdf);
    renderWithProviders(<ExportActualsMenu {...props} />);
    expect(renderRunOfShowActualsPdf).not.toHaveBeenCalled();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(pdf, "run-of-show-2026-12-19-gala-actual.pdf"));
    const input = vi.mocked(renderRunOfShowActualsPdf).mock.calls[0][0];
    expect(input.summaryLine).toBe("Started 19:31:05 · Ended 21:47:12 · 2:16:07 · planned 2:15:00");
    expect(input.subtitle).toContain("called by Anna K.");
    expect(input.subtitle).toBe("Show · Sat 19 Dec, 19:31 · Tempodrom · called by Anna K.");
  });

  it("names a rehearsal by its own day, in the subtitle and the file name", async () => {
    const start = Date.parse("2026-12-18T16:05:00Z");
    const rehearsal: ActualRun = { ...run, runId: "rh", kind: "rehearsal", startedAt: new Date(start).toISOString(), endedAt: new Date(start + 3_600_000).toISOString() };
    const pdf = new Blob(["%PDF-"], { type: "application/pdf" });
    vi.mocked(renderRunOfShowActualsPdf).mockResolvedValue(pdf);
    renderWithProviders(<ExportActualsMenu {...props} run={rehearsal} calledBy={null} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(pdf, "run-of-show-2026-12-19-gala-2026-12-18-actual.pdf"));
    const input = vi.mocked(renderRunOfShowActualsPdf).mock.calls[0][0];
    expect(input.subtitle).toBe("Rehearsal · Fri 18 Dec, 17:05 · Tempodrom");
  });

  it("toasts when the PDF fails", async () => {
    vi.mocked(renderRunOfShowActualsPdf).mockRejectedValue(new Error("boom"));
    renderWithProviders(<ExportActualsMenu {...props} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "PDF for printing" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
