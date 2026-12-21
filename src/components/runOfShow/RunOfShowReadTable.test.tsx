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
  it("shows its header row by default and hides it from view (not from screen readers) with hideHeader", () => {
    const { unmount } = renderWithProviders(<RunOfShowReadTable view={{ rows: ROWS }} columns={display()} />);
    expect(screen.getByRole("table").querySelector("thead")).not.toHaveClass("sr-only");
    unmount();
    renderWithProviders(<RunOfShowReadTable view={{ rows: ROWS }} columns={display()} hideHeader />);
    const table = screen.getByRole("table");
    expect(table.querySelector("thead")).toHaveClass("sr-only");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toContain("Notes");
  });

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

describe("RunOfShowReadTable pinning", () => {
  it("pins Time, Length and Title while the rest scrolls, and keeps band text in view", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: ROWS }} columns={display()} useColumnWidths />);
    const table = screen.getByRole("table");
    const pinned = within(table)
      .getAllByRole("columnheader")
      .filter((h) => h.dataset.pinned === "true")
      .map((h) => h.textContent);
    expect(pinned).toEqual(["Time", "Length", "Title"]);
    const opening = within(table).getByText("Opening").closest("tr") as HTMLElement;
    const cells = within(opening).getAllByRole("cell");
    expect(cells.filter((c) => c.dataset.pinned === "true")).toHaveLength(3);
    expect(cells[0]).toHaveClass("md:sticky");
    expect(within(table).getByText("Act one").closest(".md\\:sticky")).not.toBeNull();
  });

  it("pins nothing in the header-less tab window", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: ROWS }} columns={display()} hideHeader />);
    expect(screen.getByRole("table").querySelector("[data-pinned]")).toBeNull();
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

describe("RunOfShowReadTable follow", () => {
  const FOLLOW_ROWS: RunOfShowViewRow[] = [
    item({ id: "doors", title: "Doors", durationSeconds: 600, startClock: "19:45" }),
    item({ id: "s", kind: "section", title: "Act one", durationSeconds: null }),
    item({ id: "duet", title: "Aerial duet", durationSeconds: 270, startClock: "20:02" }),
    item({ id: "n", kind: "note", title: "Places", durationSeconds: null }),
    item({ id: "main", title: "Main block", durationSeconds: 2700, startClock: "20:07" }),
  ];
  const follow = {
    statuses: new Map([
      ["doors", "done"],
      ["s", "passive"],
      ["duet", "current"],
      ["n", "passive"],
      ["main", "next"],
    ] as const),
    progress: 0.5,
    currentRemaining: 134,
  };

  it("mutes done rows with their planned length and fills the current row with its countdown", () => {
    renderWithProviders(
      <RunOfShowReadTable view={{ rows: FOLLOW_ROWS }} columns={display({ columns: [] })} follow={follow} />,
    );
    const [, doors, section, duet, note, main] = screen.getAllByRole("row");
    expect(doors).toHaveAttribute("data-live", "done");
    expect(doors.className).toContain("bg-well-tint");
    expect(duet.className).not.toContain("bg-accent-tint");
    for (const cell of within(doors).getAllByRole("cell")) expect(cell.className).toContain("text-muted-foreground");
    expect(within(doors).getByText("10:00")).toBeInTheDocument();

    expect(duet).toHaveAttribute("data-live", "current");
    const fill = duet.querySelector("[data-follow-fill]") as HTMLElement;
    expect(fill.style.width).toBe("50%");
    expect(fill).toHaveAttribute("aria-hidden", "true");
    expect(within(duet).getByText("2:14").className).toContain("tabular-nums");
    expect(within(duet).queryByText("4:30")).not.toBeInTheDocument();

    expect(main).not.toHaveAttribute("data-live");
    expect(within(main).getByText("45:00")).toBeInTheDocument();
    expect(section).not.toHaveAttribute("data-live");
    expect(within(section).getByRole("cell")).toHaveAttribute("colspan", "3");
    expect(note).not.toHaveAttribute("data-live");
  });

  it("highlight: tints the whole current row and keeps its planned length, no fill, no countdown", () => {
    renderWithProviders(
      <RunOfShowReadTable
        view={{ rows: FOLLOW_ROWS }}
        columns={display({ columns: [] })}
        follow={{ ...follow, currentStyle: "highlight" }}
      />,
    );
    const [, doors, , duet] = screen.getAllByRole("row");
    expect(duet).toHaveAttribute("data-live", "current");
    expect(duet.className).toContain("bg-accent-tint");
    expect(duet.querySelector("[data-follow-fill]")).toBeNull();
    expect(within(duet).getByText("4:30")).toBeInTheDocument();
    expect(within(duet).queryByText("2:14")).not.toBeInTheDocument();
    expect(within(duet).getByText("Aerial duet").className).toContain("font-semibold");
    expect(doors.className).toContain("bg-well-tint");
  });

  it("highlight: the phone list tints the current item the same way", () => {
    renderWithProviders(
      <RunOfShowReadList
        view={{ rows: FOLLOW_ROWS }}
        columns={display({ columns: [] })}
        follow={{ ...follow, currentStyle: "highlight" }}
      />,
    );
    const duet = screen.getByText("Aerial duet").closest("li")!;
    expect(duet.className).toContain("bg-accent-tint");
    expect(duet.querySelector("[data-follow-fill]")).toBeNull();
    expect(within(duet).getByText("4:30")).toBeInTheDocument();
    expect(within(duet).queryByText("2:14")).not.toBeInTheDocument();
  });

  it("shows over time as +m:ss in the risk tone", () => {
    renderWithProviders(
      <RunOfShowReadTable
        view={{ rows: FOLLOW_ROWS }}
        columns={display({ columns: [] })}
        follow={{ ...follow, progress: 1, currentRemaining: -30 }}
      />,
    );
    const duet = screen.getAllByRole("row")[3];
    expect(within(duet).getByText("+0:30").className).toContain("text-[var(--red-600)]");
  });

  it("keeps the planned length on the current row when there is no countdown", () => {
    renderWithProviders(
      <RunOfShowReadTable
        view={{ rows: FOLLOW_ROWS }}
        columns={display({ columns: [] })}
        follow={{ ...follow, progress: 0, currentRemaining: null }}
      />,
    );
    const duet = screen.getAllByRole("row")[3];
    expect(within(duet).getByText("4:30")).toBeInTheDocument();
  });

  it("hands each row element to rowRef", () => {
    const seen = new Map<string, HTMLElement | null>();
    renderWithProviders(
      <RunOfShowReadTable
        view={{ rows: FOLLOW_ROWS }}
        columns={display({ columns: [] })}
        follow={follow}
        rowRef={(id) => (el) => seen.set(id, el)}
      />,
    );
    expect(seen.get("duet")).toBe(screen.getAllByRole("row")[3]);
    expect(seen.get("s")).toBe(screen.getAllByRole("row")[2]);
  });

  it("renders no follow markers without follow", () => {
    const { container } = renderWithProviders(
      <RunOfShowReadTable view={{ rows: FOLLOW_ROWS }} columns={display({ columns: [] })} />,
    );
    expect(container.querySelector("[data-live]")).toBeNull();
    expect(container.querySelector("[data-follow-fill]")).toBeNull();
  });

  it("marks and fills the phone list the same way", () => {
    renderWithProviders(
      <RunOfShowReadList view={{ rows: FOLLOW_ROWS }} columns={display({ columns: [] })} follow={follow} />,
    );
    const doors = screen.getByText("Doors").closest("li")!;
    expect(doors).toHaveAttribute("data-live", "done");
    expect(doors.className).toContain("text-muted-foreground");
    expect(doors.className).toContain("bg-well-tint");
    expect(within(doors).getByText("10:00")).toBeInTheDocument();
    const duet = screen.getByText("Aerial duet").closest("li")!;
    expect(duet.className).not.toContain("bg-accent-tint");
    expect(duet).toHaveAttribute("data-live", "current");
    expect((duet.querySelector("[data-follow-fill]") as HTMLElement).style.width).toBe("50%");
    expect(within(duet).getByText("2:14")).toBeInTheDocument();
    expect(within(duet).queryByText("4:30")).not.toBeInTheDocument();
  });

  it("labels the current row's countdown Left on the phone list, other rows keep Length", () => {
    renderWithProviders(
      <RunOfShowReadList view={{ rows: FOLLOW_ROWS }} columns={display({ columns: [] })} follow={follow} />,
    );
    const duet = screen.getByText("Aerial duet").closest("li")!;
    expect(within(duet).getByText("Left")).toBeInTheDocument();
    expect(within(duet).queryByText("Length")).not.toBeInTheDocument();
    const doors = screen.getByText("Doors").closest("li")!;
    expect(within(doors).getByText("Length")).toBeInTheDocument();
  });
});

describe("RunOfShowReadTable scan", () => {
  const marcus = { artistId: "m", name: "Marcus Bell", stillBooked: true };
  const SHEET: RunOfShowViewRow[] = [
    item({ id: "s1", kind: "section", title: "Pregame", durationSeconds: null, startClock: "19:30" }),
    item({ id: "a", title: "Doors open", durationSeconds: 900, startClock: "19:30" }),
    item({ id: "b", title: "Anthem", durationSeconds: 180, startClock: "19:45", offsetSeconds: 900 }),
    item({ id: "s2", kind: "section", title: "Game", durationSeconds: null, startClock: "19:48", offsetSeconds: 1080 }),
    item({ id: "c", title: "First half", durationSeconds: 2400, startClock: "19:48", offsetSeconds: 1080 }),
    item({ id: "n", kind: "note", title: "Timeouts on the videoboard", durationSeconds: null, startClock: "20:28", offsetSeconds: 3480 }),
    item({ id: "d", title: "Halftime", durationSeconds: 900, startClock: "20:28", offsetSeconds: 3480, artists: [marcus] }),
  ];
  const builtins = () => display({ columns: [], showArtists: true });

  it("gives each section header a swatch, its span and its row count", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} />);
    const pregame = document.querySelector('[data-section-id="s1"]') as HTMLElement;
    expect(pregame.querySelector("[data-section-span]")).toHaveTextContent("19:30 to 19:48 · 18:00");
    expect(pregame.querySelector("[data-section-count]")).toHaveTextContent("2 rows");
    const game = document.querySelector('[data-section-id="s2"]') as HTMLElement;
    expect(game.querySelector("[data-section-span]")).toHaveTextContent("19:48 to 20:43 · 55:00");
    expect(game.querySelector("[data-section-count]")).toHaveTextContent("2 rows, 1 note");
  });

  it("marks a note with its icon and starts it at the Title column", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} />);
    const note = screen.getByText("Timeouts on the videoboard").closest("tr") as HTMLElement;
    expect(note.querySelector("[data-note-icon]")).not.toBeNull();
    const cells = note.querySelectorAll("td");
    expect(cells).toHaveLength(3);
    expect(cells[0]).toHaveTextContent("");
    expect(cells[1]).toHaveTextContent("");
    expect(cells[2]).toHaveAttribute("colspan", "2");
    expect(cells[2]).toHaveTextContent("Timeouts on the videoboard");
  });

  it("puts a length bar under each timed length, scaled to the longest row", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} />);
    const bar = (title: string) =>
      (screen.getByText(title).closest("tr") as HTMLElement).querySelector("[data-length-bar] > span") as HTMLElement;
    expect(bar("First half").style.width).toBe("100%");
    expect(bar("Doors open").style.width).toBe("38%");
    expect(bar("Anthem").style.width).toBe("8%");
  });

  it("sets the start time semibold and the title as the strongest text", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} />);
    const cells = within(screen.getByText("Doors open").closest("tr") as HTMLElement).getAllByRole("cell");
    expect(cells[0].className).toMatch(/font-semibold/);
    expect(cells[2].className).toMatch(/font-medium/);
    expect(cells[2].className).toMatch(/text-foreground/);
  });

  it("keeps the plain bands and no bars in the header-less tab window", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} hideHeader />);
    expect(document.querySelector("[data-section-span]")).toBeNull();
    expect(document.querySelector("[data-length-bar]")).toBeNull();
    expect(document.querySelector("[data-note-icon]")).toBeNull();
  });

  it("focus tints the person's rows, fills their chip and fades every other row", () => {
    renderWithProviders(
      <RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} focus={{ artistId: "m", rowIds: new Set(["d"]) }} />,
    );
    const halftime = screen.getByText("Halftime").closest("tr") as HTMLElement;
    expect(halftime).toHaveAttribute("data-focused", "true");
    expect(halftime.className).toMatch(/bg-accent-tint/);
    expect(halftime.querySelector('[data-artist-chip="m"]')).toHaveAttribute("data-focused", "true");
    const doors = screen.getByText("Doors open").closest("tr") as HTMLElement;
    expect(doors).toHaveAttribute("data-faded", "true");
    expect(doors.className).toMatch(/opacity-55/);
    expect(screen.getByText("Timeouts on the videoboard").closest("tr")).toHaveAttribute("data-faded", "true");
    expect(document.querySelector('[data-section-id="s1"]')).not.toHaveAttribute("data-faded");
  });

  it("fades nothing without a focus", () => {
    renderWithProviders(<RunOfShowReadTable view={{ rows: SHEET }} columns={builtins()} />);
    expect(document.querySelector("[data-faded]")).toBeNull();
    expect(document.querySelector("[data-focused]")).toBeNull();
  });
});
