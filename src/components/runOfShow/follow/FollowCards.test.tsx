import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { DisplayColumn } from "@/lib/runOfShow/columns";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { FollowCards } from "./FollowCards";

const col = (key: string, kind: DisplayColumn["kind"], label: string): DisplayColumn => ({
  key, kind, label, defaultLabel: null, customLabel: false, width: 120, visible: true,
});
const COLUMNS = [col("time", "time", "Time"), col("duration", "duration", "Length"), col("title", "title", "Title"), col("artists", "artists", "Artists"), col("light", "cell", "Light"), col("notes", "cell", "Notes")];
const artist = (artistId: string, name: string) => ({ artistId, name, stillBooked: true });
const row = (id: string, extra: Partial<RunOfShowViewRow>): RunOfShowViewRow => ({
  id, kind: "item", title: id, durationSeconds: 1200, startClock: "19:50", offsetSeconds: 0, timed: true, cells: {}, artists: [], ...extra,
});
const ROWS: RunOfShowViewRow[] = [
  row("Opening scene", { startClock: "19:32", artists: [artist("me", "Dev Artist"), artist("a", "Ensemble 01"), artist("b", "Ensemble 02")] }),
  row("Scene 2", { artists: [artist("me", "Dev Artist"), artist("a", "Ensemble 01")], cells: { light: "LX 13 to 24", notes: "Quick change" } }),
  { ...row("act2", {}), kind: "section", title: "Act 2", durationSeconds: null },
  { ...row("note", {}), kind: "note", title: "Bar open", durationSeconds: null },
  row("Interval", { startClock: "20:10" }),
];
const follow = {
  statuses: new Map([["Opening scene", "done" as const], ["Scene 2", "current" as const], ["Interval", "upcoming" as const]]),
  progress: 0.4,
  currentRemaining: 600,
};

function setup(extra: Partial<React.ComponentProps<typeof FollowCards>> = {}) {
  return renderWithProviders(
    <FollowCards view={{ rows: ROWS }} columns={COLUMNS} follow={follow} mineIds={new Set(["Opening scene", "Scene 2"])} myArtistId="me" notesKey="notes" {...extra} />,
  );
}
const card = (title: string) => screen.getByText(title, { selector: "span" }).closest("li")!;

describe("FollowCards", () => {
  it("tags the viewer's rows You and folds the artists with the viewer first", () => {
    setup();
    const opening = card("Opening scene");
    expect(within(opening).getAllByText("You")).toHaveLength(1);
    expect(opening).toHaveTextContent("You, Ensemble 01 +1");
    expect(within(card("Interval")).queryByText("You")).toBeNull();
  });

  it("marks the current card and mutes done cards", () => {
    setup();
    expect(card("Scene 2")).toHaveAttribute("aria-current", "step");
    expect(card("Scene 2").className).toContain("bg-accent-tint");
    expect(card("Opening scene")).toHaveAttribute("data-live", "done");
    expect(card("Opening scene").className).toContain("text-muted-foreground");
  });

  it("labels cells, except the notes column, and keeps the planned length on the current card", () => {
    setup();
    const scene = card("Scene 2");
    expect(scene).toHaveTextContent("Light: LX 13 to 24");
    expect(scene).toHaveTextContent("Quick change");
    expect(scene).not.toHaveTextContent("Notes:");
    expect(scene).toHaveTextContent("20:00");
  });

  it("renders sections as eyebrows and notes as plain lines", () => {
    setup();
    expect(screen.getByText("Act 2").className).toContain("uppercase");
    expect(screen.getByText("Bar open").closest("li")?.className).not.toContain("rounded-card");
  });

  it("leaves hidden columns off the cards", () => {
    setup({ columns: COLUMNS.filter((c) => c.kind !== "artists" && c.kind !== "time") });
    expect(card("Opening scene")).not.toHaveTextContent("Ensemble");
    expect(card("Opening scene")).not.toHaveTextContent("19:32");
  });
});
