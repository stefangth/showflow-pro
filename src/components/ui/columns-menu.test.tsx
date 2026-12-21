import { useState } from "react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/i18n";
import type { FitResult, ListColumn } from "@/lib/listColumns/fitColumns";
import { ColumnsMenu, HiddenColumnsChip } from "./columns-menu";
import { TONES } from "./tones";

const COLUMNS: ListColumn[] = [
  { id: "first", label: "Name", minWidth: 180 },
  { id: "sub", label: "Sub-program", minWidth: 160, autoHide: 2, foldInto: "first" },
  { id: "cat", label: "Category", minWidth: 140, autoHide: 1 },
  { id: "slots", label: "Slots", minWidth: 90 },
];
const NARROW: FitResult = { shown: ["first", "slots"], hiddenToFit: ["cat", "sub"], folded: ["sub"], overflow: false };
const WIDE: FitResult = { shown: ["first", "sub", "cat", "slots"], hiddenToFit: [], folded: [], overflow: false };

function props(fit: FitResult, over: Partial<Parameters<typeof ColumnsMenu>[0]> = {}) {
  return { columns: COLUMNS, fit, choices: {}, onChange: vi.fn(), onReset: vi.fn(), ...over };
}

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe("ColumnsMenu", () => {
  it("button shows the hidden count", () => {
    render(<ColumnsMenu {...props(NARROW)} />);
    const button = screen.getByRole("button", { name: /Columns/ });
    expect(button).toHaveAccessibleName(expect.stringContaining("2 hidden"));
  });

  it("button has no count when nothing is hidden to fit", () => {
    render(<ColumnsMenu {...props(WIDE)} />);
    expect(screen.getByRole("button", { name: "Columns" })).toBeInTheDocument();
  });

  it("menu labels", async () => {
    render(<ColumnsMenu {...props(NARROW)} />);
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Show columns")).toBeInTheDocument();
    expect(within(dialog).getByTestId("column-row-first")).toHaveTextContent("Always shown");
    expect(within(dialog).getByRole("checkbox", { name: "Name" })).toBeDisabled();
    expect(within(dialog).getByRole("checkbox", { name: "Name" })).toBeChecked();
    expect(within(dialog).getByTestId("column-row-cat")).toHaveTextContent("Hidden to fit");
    expect(within(dialog).getByTestId("column-row-sub")).toHaveTextContent("Under the name");
    // Folded columns still show, as a line under the name: half ticked.
    expect(within(dialog).getByRole("checkbox", { name: "Sub-program" })).toBePartiallyChecked();
    expect(within(dialog).getByRole("checkbox", { name: "Category" })).not.toBeChecked();
    expect(within(dialog).getByText("Saved for you on this device")).toBeInTheDocument();
  });

  it("marks a folded column in the neutral tone: amber means waiting on a person", async () => {
    render(<ColumnsMenu {...props(NARROW)} />);
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    const pill = within(await screen.findByTestId("column-row-sub")).getByText("Under the name");
    expect(pill.className).toContain(TONES.neutral.bg);
    expect(pill.className).not.toContain(TONES.waiting.bg);
  });

  it("ticking calls onChange", async () => {
    const p = props(NARROW);
    render(<ColumnsMenu {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Category" }));
    expect(p.onChange).toHaveBeenCalledWith("cat", true);
  });

  it("ticking a folded column gives it its own column", () => {
    const p = props(NARROW);
    render(<ColumnsMenu {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Sub-program" }));
    expect(p.onChange).toHaveBeenCalledWith("sub", true);
  });

  it("unticking a shown column calls onChange with false", async () => {
    const p = props(WIDE);
    render(<ColumnsMenu {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Slots" }));
    expect(p.onChange).toHaveBeenCalledWith("slots", false);
  });

  it("Reset is enabled by canReset even when no live choice is left", () => {
    render(<ColumnsMenu {...props(WIDE, { canReset: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByRole("button", { name: "Reset" })).not.toBeDisabled();
  });

  it("Reset is disabled with nothing saved", () => {
    render(<ColumnsMenu {...props(WIDE, { canReset: false })} />);
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
  });

  it("reset calls onReset", async () => {
    const p = props(NARROW, { choices: { cat: true }, canReset: true });
    render(<ColumnsMenu {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Reset" }));
    expect(p.onReset).toHaveBeenCalled();
  });
});

describe("HiddenColumnsChip", () => {
  it("chip names what is hidden", () => {
    render(<HiddenColumnsChip {...props(NARROW)} />);
    const chip = screen.getByRole("button", { name: "2 columns hidden to fit: Category, Sub-program. Choose columns" });
    expect(chip).toHaveTextContent("+2 columns");
  });

  it("uses the singular for one column", () => {
    render(<HiddenColumnsChip {...props({ ...NARROW, hiddenToFit: ["cat"], folded: [] })} />);
    expect(screen.getByRole("button", { name: "1 column hidden to fit: Category. Choose columns" })).toHaveTextContent(
      "+1 column",
    );
  });

  it("chip is absent when nothing is hidden", () => {
    const { container } = render(<HiddenColumnsChip {...props(WIDE)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the same menu", async () => {
    render(<HiddenColumnsChip {...props(NARROW)} />);
    fireEvent.click(screen.getByRole("button", { name: /hidden to fit/ }));
    expect(await screen.findByText("Show columns")).toBeInTheDocument();
  });
});

describe("HiddenColumnsChip while open", () => {
  /** Ticking a hidden column brings it back, so nothing is hidden any more. */
  function Harness() {
    const [fit, setFit] = useState<FitResult>({ ...NARROW, hiddenToFit: ["cat"], folded: [] });
    return (
      <HiddenColumnsChip
        columns={COLUMNS}
        fit={fit}
        choices={{}}
        onChange={() => setFit(WIDE)}
        onReset={() => {}}
      />
    );
  }

  it("ticking the last hidden column keeps the menu open", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /hidden to fit/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Category" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Category" })).toBeChecked();
  });

  it("hands focus to the toolbar Columns button when it closes and goes away", async () => {
    function ListHarness() {
      const [fit, setFit] = useState<FitResult>({ ...NARROW, hiddenToFit: ["cat"], folded: [] });
      const p = { columns: COLUMNS, fit, choices: {}, onChange: () => setFit(WIDE), onReset: () => {} };
      return (
        <div>
          <ColumnsMenu {...p} />
          <div role="table">
            <HiddenColumnsChip {...p} />
          </div>
        </div>
      );
    }
    render(<ListHarness />);
    fireEvent.click(screen.getByRole("button", { name: /hidden to fit/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Category" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("button", { name: /hidden to fit/ })).not.toBeInTheDocument();
    // Radix moves focus on close in the next task.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Columns" })));
  });

  it("goes away once the menu closes with nothing hidden", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /hidden to fit/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Category" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /hidden to fit/ })).not.toBeInTheDocument();
  });
});

describe("German", () => {
  it("reads Spalten", async () => {
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    render(
      <>
        <ColumnsMenu {...props(NARROW)} />
        <HiddenColumnsChip {...props(NARROW)} />
      </>,
    );
    expect(screen.getByRole("button", { name: /^Spalten/ })).toBeInTheDocument();
    expect(screen.getByText("+2 Spalten")).toBeInTheDocument();
  });
});
