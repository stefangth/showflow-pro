import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowColumn } from "@/data/runOfShow";
import { resolveColumns } from "@/lib/runOfShow/columns";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { RunOfShowReadList, RunOfShowReadTable } from "./RunOfShowReadTable";
import { TotalVsPlan } from "./TotalVsPlan";

const item = (over: Partial<RunOfShowViewRow>): RunOfShowViewRow => ({
  id: "r",
  kind: "item",
  title: "Opening",
  durationSeconds: 720,
  startClock: "19:30",
  offsetSeconds: 0,
  timed: true,
  cells: {},
  artists: [],
  ...over,
});

const LABELS = { time: "Time", duration: "Length", title: "Title", artists: "Artists" };
const DEPARTMENTS: RunOfShowColumn[] = [
  { key: "notes", label: "Notes", width: 160, visible: true },
  { key: "light", label: "Light", width: 160, visible: true },
];

function display(opts: { showArtists?: boolean; builtin?: unknown; order?: unknown; columns?: RunOfShowColumn[] } = {}) {
  return resolveColumns(
    { columns: opts.columns ?? DEPARTMENTS, builtin_columns: opts.builtin ?? {}, column_order: opts.order ?? [] },
    LABELS,
    opts.showArtists ?? false,
  );
}

const ROWS: RunOfShowViewRow[] = [
  item({ id: "s", kind: "section", title: "Act one", durationSeconds: null }),
  item({ id: "o", title: "Opening", cells: { notes: "Haze on", light: "Cue 12" } }),
  item({ id: "n", kind: "note", title: "Places at 19:33", durationSeconds: null }),
];

describe("RunOfShowReadTable columns", () => {
  it("read table follows order and renamed labels", () => {
    renderWithProviders(
      <RunOfShowReadTable
        view={{ rows: ROWS }}
        columns={display({
          order: ["time", "duration", "title", "notes", "artists", "light"],
          builtin: { duration: { label: "Duration" }, title: { label: "Act" }, artists: { label: "Performers" } },
          showArtists: true,
        })}
      />,
    );
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Time",
      "Duration",
      "Act",
      "Notes",
      "Performers",
      "Light",
    ]);
    const opening = screen.getAllByRole("row")[2];
    expect(within(opening).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "19:30",
      "12:00",
      "Opening",
      "Haze on",
      "",
      "Cue 12",
    ]);
  });

  it("title hidden keeps section bands", () => {
    renderWithProviders(
      <RunOfShowReadTable view={{ rows: ROWS }} columns={display({ builtin: { title: { visible: false } } })} />,
    );
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Time", "Length", "Notes", "Light"]);
    const [, section, item, note] = screen.getAllByRole("row");
    const band = within(section).getByRole("cell");
    expect(band).toHaveTextContent("Act one");
    expect(band).toHaveAttribute("colspan", "4");
    expect(within(note).getByRole("cell")).toHaveAttribute("colspan", "4");
    expect(within(item).queryByText("Opening")).not.toBeInTheDocument();
  });

  it("hides Time and Length from display only, and keeps the Not timed pill", () => {
    renderWithProviders(
      <RunOfShowReadTable
        view={{ rows: [item({ id: "w", title: "Walk in", timed: false })] }}
        columns={display({ builtin: { duration: { visible: false }, time: { visible: false } } })}
      />,
    );
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Title", "Notes", "Light"]);
    const walk = screen.getAllByRole("row")[1];
    expect(within(walk).getByText("Not timed")).toBeInTheDocument();
    expect(within(walk).queryByText("19:30")).not.toBeInTheDocument();
  });
});

describe("RunOfShowReadList", () => {
  it("stacks each column as label and value in order, renamed labels included", () => {
    renderWithProviders(
      <RunOfShowReadList
        view={{ rows: ROWS }}
        columns={display({
          order: ["light", "time", "title", "duration", "notes"],
          builtin: { duration: { label: "Duration" } },
        })}
      />,
    );
    expect(screen.getByText("Act one")).toBeInTheDocument();
    expect(screen.getByText("Places at 19:33")).toBeInTheDocument();
    const opening = screen.getByText("Opening").closest("li")!;
    expect(within(opening).getByText("19:30")).toBeInTheDocument();
    const terms = within(opening).getAllByRole("term").map((t) => t.textContent);
    expect(terms).toEqual(["Light", "Duration", "Notes"]);
    const values = within(opening).getAllByRole("definition").map((d) => d.textContent);
    expect(values).toEqual(["Cue 12", "12:00", "Haze on"]);
  });

  it("leaves out empty values and keeps bands with Title hidden", () => {
    renderWithProviders(
      <RunOfShowReadList
        view={{ rows: [...ROWS, item({ id: "w", title: "Walk in", timed: false, cells: { light: "House at 60" } })] }}
        columns={display({ builtin: { title: { visible: false } } })}
      />,
    );
    expect(screen.getByText("Act one")).toBeInTheDocument();
    expect(screen.queryByText("Walk in")).not.toBeInTheDocument();
    expect(screen.getByText("Not timed")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    const walk = items[items.length - 1];
    expect(within(walk).getAllByRole("term").map((t) => t.textContent)).toEqual(["Length", "Light"]);
  });
});

describe("RunOfShowReadTable timing", () => {
  it("shows a left out row's length struck through with the Not timed pill", () => {
    renderWithProviders(
      <RunOfShowReadTable
        view={{
          rows: [
            item({ id: "w", title: "Walk in", durationSeconds: 1800, timed: false }),
            item({ id: "o", title: "Opening" }),
          ],
        }}
        columns={display({ columns: [] })}
      />,
    );
    const [, walk, open] = screen.getAllByRole("row");
    expect(within(walk).getByText("Not timed")).toBeInTheDocument();
    expect(within(walk).getByText("30:00").className).toMatch(/line-through/);
    expect(within(walk).getByText("19:30").className).toMatch(/text-muted-foreground/);
    expect(within(open).queryByText("Not timed")).not.toBeInTheDocument();
    expect(within(open).getByText("12:00").className).not.toMatch(/line-through/);
  });
});

describe("TotalVsPlan", () => {
  it("adds how many rows are not timed", () => {
    renderWithProviders(<TotalVsPlan totalSeconds={1230} delta={null} untimedCount={1} />);
    expect(screen.getByText(/row not timed/).textContent).toBe("1 row not timed");
  });

  it("says nothing about timing when every row counts", () => {
    renderWithProviders(<TotalVsPlan totalSeconds={1230} delta={null} untimedCount={0} />);
    expect(screen.queryByText(/not timed/)).not.toBeInTheDocument();
  });
});
