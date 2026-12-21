import { afterEach, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Table, TableBody, TableCell, TableHead, TableRow } from "./table";
import { PINNED_HOVER_TINT, PINNED_ON_WELL } from "./pinned-cell";

const OVERFLOW = "group-data-[overflow=true]/list:";
/** The wash classes that paint regardless of whether the list overflows. */
const unconditionalWashes = (className: string) =>
  className.split(/\s+/).filter(c => c.includes("before:bg-") && !c.startsWith(OVERFLOW));

describe("Table primitives", () => {
  describe("TableCell with numeric prop", () => {
    it("right-aligns numeric cells with tabular sans figures, never mono", () => {
      render(
        <table>
          <tbody>
            <tr>
              <TableCell numeric>42</TableCell>
            </tr>
          </tbody>
        </table>,
      );
      const cell = screen.getByText("42");
      expect(cell.className).toContain("text-right");
      expect(cell.className).toContain("tabular-nums");
      // Money and counts in a table column are Geist Sans with tabular figures,
      // which measures identically to Geist Mono. Mono is only for <Token>.
      expect(cell.className).not.toContain("font-mono");
    });

    it("does not add numeric classes when numeric is false", () => {
      render(
        <table>
          <tbody>
            <tr>
              <TableCell numeric={false}>text</TableCell>
            </tr>
          </tbody>
        </table>,
      );
      const cell = screen.getByText("text");
      expect(cell.className).not.toContain("font-mono");
    });

    it("does not add numeric classes when numeric is undefined", () => {
      render(
        <table>
          <tbody>
            <tr>
              <TableCell>text</TableCell>
            </tr>
          </tbody>
        </table>,
      );
      const cell = screen.getByText("text");
      expect(cell.className).not.toContain("font-mono");
    });
  });

  describe("TableHead with numeric prop", () => {
    it("right-aligns numeric header cells", () => {
      render(
        <table>
          <thead>
            <tr>
              <TableHead numeric>Amount</TableHead>
            </tr>
          </thead>
        </table>,
      );
      const cell = screen.getByText("Amount");
      expect(cell.className).toContain("text-right");
    });

    it("left-aligns when numeric is false", () => {
      render(
        <table>
          <thead>
            <tr>
              <TableHead numeric={false}>Name</TableHead>
            </tr>
          </thead>
        </table>,
      );
      const cell = screen.getByText("Name");
      expect(cell.className).toContain("text-left");
      expect(cell.className).not.toContain("text-right");
    });
  });

  describe("density compliance", () => {
    it("TableCell uses text-control size", () => {
      render(
        <table>
          <tbody>
            <tr>
              <TableCell>content</TableCell>
            </tr>
          </tbody>
        </table>,
      );
      const cell = screen.getByText("content");
      expect(cell.className).toContain("text-control");
    });

    it("TableHead uses text-eyebrow size", () => {
      render(
        <table>
          <thead>
            <tr>
              <TableHead>Header</TableHead>
            </tr>
          </thead>
        </table>,
      );
      const cell = screen.getByText("Header");
      expect(cell.className).toContain("text-eyebrow");
    });

    // Regression: tailwind-merge doesn't know this project's custom
    // fontSize scale (eyebrow/control/...) out of the box, so it lumps
    // `text-eyebrow` into the same conflict group as `text-*` color
    // utilities and silently drops one of the two when both are present.
    // See src/lib/utils.ts's extendTailwindMerge config.
    it("keeps both the eyebrow size and the muted-foreground color", () => {
      render(
        <table>
          <thead>
            <tr>
              <TableHead>Header</TableHead>
            </tr>
          </thead>
        </table>,
      );
      const cell = screen.getByText("Header");
      expect(cell.className).toContain("text-eyebrow");
      expect(cell.className).toContain("text-muted-foreground");
    });
  });

  describe("pinned prop", () => {
    it("pins a pinned cell to the left", () => {
      render(
        <table>
          <tbody>
            <tr>
              <TableCell pinned>first</TableCell>
              <TableCell>second</TableCell>
            </tr>
          </tbody>
        </table>,
      );
      expect(screen.getByText("first").className).toContain("sticky");
      expect(screen.getByText("second").className).not.toContain("sticky");
    });

    it("pins a pinned header cell to the left", () => {
      render(
        <table>
          <thead>
            <tr>
              <TableHead pinned>Name</TableHead>
            </tr>
          </thead>
        </table>,
      );
      expect(screen.getByText("Name").className).toContain("sticky");
    });

    it("follows the row's hover and selected wash instead of painting over it", () => {
      render(
        <table>
          <tbody>
            <TableRow data-testid="row">
              <TableCell pinned>first</TableCell>
            </TableRow>
          </tbody>
        </table>,
      );
      expect(screen.getByTestId("row").className).toContain("group/row");
      const cell = screen.getByText("first").className;
      expect(cell).toContain(`${OVERFLOW}group-hover/row:before:bg-muted/50`);
      expect(cell).toContain(`${OVERFLOW}group-data-[state=selected]/row:before:bg-muted`);
    });
  });
});

describe("Table overflow signal", () => {
  afterEach(() => vi.restoreAllMocks());

  function renderTable() {
    return render(
      <Table>
        <TableBody>
          <TableRow>
            <TableCell pinned>first</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
  }

  it("marks its scroller when the table is wider than the box", () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    const { container } = renderTable();
    const scroller = container.firstElementChild as HTMLElement;
    expect(scroller.className).toContain("group/list");
    expect(scroller).toHaveAttribute("data-overflow", "true");
  });

  it("says no overflow when it fits", () => {
    const { container } = renderTable();
    expect(container.firstElementChild).toHaveAttribute("data-overflow", "false");
  });

  it("paints no wash of its own on a pinned cell while the table fits", () => {
    // The row already paints its hover; a second wash on the first cell would read darker.
    renderTable();
    expect(unconditionalWashes(screen.getByText("first").className)).toEqual([]);
    expect(unconditionalWashes(PINNED_HOVER_TINT)).toEqual([]);
    expect(unconditionalWashes(PINNED_ON_WELL)).toEqual([]);
  });
});
