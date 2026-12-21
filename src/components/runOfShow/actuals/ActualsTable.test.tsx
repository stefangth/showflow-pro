import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import type { ActualRow } from "@/lib/runOfShow/actuals";
import { ActualsTable } from "./ActualsTable";

const at = (hms: string) => Date.parse(`2026-12-19T${hms}+01:00`);

const item = (over: Partial<Extract<ActualRow, { kind: "item" }>>): ActualRow => ({
  kind: "item",
  key: "k",
  title: "Row",
  removed: false,
  played: true,
  skipped: false,
  plannedStartMs: at("19:30:00"),
  actualStartMs: at("19:31:05"),
  plannedSeconds: 900,
  actualSeconds: 940,
  diffSeconds: 40,
  tone: "waiting",
  earlyShare: 0,
  lateShare: 0.27,
  ...over,
});

const rows: ActualRow[] = [
  item({ key: "walk", title: "Walk in music" }),
  { kind: "section", key: "s1", title: "Act one" },
  item({
    key: "open",
    title: "Opening number",
    plannedStartMs: at("19:47:00"),
    actualStartMs: at("19:48:55"),
    plannedSeconds: 510,
    actualSeconds: 495,
    diffSeconds: -15,
    tone: "neutral",
    earlyShare: 0.1,
    lateShare: 0,
  }),
  item({
    key: "main",
    title: "Act one main block",
    plannedStartMs: at("20:06:00"),
    actualStartMs: at("20:08:15"),
    plannedSeconds: 2700,
    actualSeconds: 2800,
    diffSeconds: 100,
    tone: "waiting",
    lateShare: 0.67,
  }),
  item({
    key: "skip",
    title: "Encore",
    played: false,
    actualStartMs: null,
    actualSeconds: null,
    diffSeconds: null,
    tone: "neutral",
    lateShare: 0,
  }),
  item({ key: "gone", title: "Cut scene", removed: true, plannedSeconds: 60, actualSeconds: 60, diffSeconds: 0, tone: "neutral", lateShare: 0 }),
];

const rowOf = (title: string) => screen.getByText(title).closest("tr") as HTMLElement;

describe("ActualsTable", () => {
  it("renders the eyebrow headers, numeric columns flagged", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["Title", "Planned", "Started", "Length", "Took", "Difference"]);
    expect(screen.getByRole("columnheader", { name: "Planned" }).className).toContain("text-right");
    expect(screen.getByRole("columnheader", { name: "Title" }).className).not.toContain("text-right");
  });

  it("shows planned floored to the minute and started to the second", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    const walk = within(rowOf("Walk in music"));
    expect(walk.getByText("19:30")).toBeInTheDocument();
    expect(walk.getByText("19:31:05")).toBeInTheDocument();
    expect(walk.getByText("15:00")).toBeInTheDocument();
    expect(walk.getByText("15:40")).toBeInTheDocument();
    const diff = walk.getByText("0:40");
    expect(diff.className).toContain(TONES.waiting.fg);
    expect(diff.className).toContain("tabular-nums");
    expect(diff.parentElement?.textContent).toBe("0:40 over");
    expect(diff.parentElement?.className).toContain("font-semibold");
    expect(diff.parentElement?.className).toContain("whitespace-nowrap");
  });

  it("keeps early grey and every overrun amber", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    expect(within(rowOf("Opening number")).getByText("0:15").className).toContain(TONES.neutral.fg);
    expect(within(rowOf("Opening number")).getByText("0:15").parentElement?.textContent).toBe("0:15 early");
    expect(within(rowOf("Act one main block")).getByText("1:40").className).toContain(TONES.waiting.fg);
    expect(within(rowOf("Act one main block")).getByText("1:40").parentElement?.textContent).toBe("1:40 over");
  });

  it("calls a difference within 10 seconds On time, with no bar", () => {
    renderWithProviders(
      <ActualsTable rows={[item({ key: "close", title: "Close call", diffSeconds: 8, tone: "neutral", lateShare: 0 })]} venueZone="Europe/Berlin" />,
    );
    expect(within(rowOf("Close call")).getByText("On time").className).toContain(TONES.neutral.fg);
    expect(rowOf("Close call").querySelector("[data-bar]")).toBeNull();
  });

  it("marks a row stepped through as Skipped, with its time but no bar", () => {
    renderWithProviders(
      <ActualsTable
        rows={[item({ key: "skip2", title: "Finale", skipped: true, plannedSeconds: 300, actualSeconds: 6, diffSeconds: -294, tone: "neutral", lateShare: 0 })]}
        venueZone="Europe/Berlin"
      />,
    );
    const r = within(rowOf("Finale"));
    expect(r.getByText("Skipped").className).toContain(TONES.neutral.fg);
    expect(r.getByText("0:06")).toBeInTheDocument();
    expect(rowOf("Finale").querySelector("[data-bar]")).toBeNull();
    expect(rowOf("Finale").textContent).not.toContain("early");
  });

  it("renders sections as a full-width band", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    const band = screen.getByText("Act one").closest("td") as HTMLElement;
    expect(band).toHaveAttribute("colspan", "6");
    expect(band.className).toContain("bg-accent-tint");
  });

  it("shows a never played row as Not played with no bar (approval item B)", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    const r = within(rowOf("Encore"));
    expect(r.getByText("Not played").className).toContain(TONES.neutral.fg);
    expect(r.getByText("Not played").className).toContain("text-right");
    expect(r.getByText("19:30")).toBeInTheDocument();
    expect(rowOf("Encore").querySelector("[data-bar]")).toBeNull();
    expect(rowOf("Encore").textContent).not.toContain("19:31");
  });

  it("badges a removed row (approval item C)", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    expect(within(rowOf("Cut scene")).getByText("Removed")).toBeInTheDocument();
    expect(within(rowOf("Cut scene")).getByText("On time")).toBeInTheDocument();
  });

  it("shows no planned start for a removed row", () => {
    const withStart = item({ key: "gone2", title: "Cut again", removed: true, plannedStartMs: null });
    renderWithProviders(<ActualsTable rows={[withStart]} venueZone="Europe/Berlin" />);
    const cells = rowOf("Cut again").querySelectorAll("td");
    expect(cells[1].textContent).toBe("");
  });

  it("explains how times were recorded", () => {
    renderWithProviders(<ActualsTable rows={rows} venueZone="Europe/Berlin" />);
    expect(screen.getByText("Times were recorded when the caller pressed Next.")).toBeInTheDocument();
  });
});
