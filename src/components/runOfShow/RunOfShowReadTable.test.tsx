import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { RunOfShowReadTable } from "./RunOfShowReadTable";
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
        columns={[]}
        showArtists={false}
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
