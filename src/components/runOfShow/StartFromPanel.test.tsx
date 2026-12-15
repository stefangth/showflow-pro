import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowCopySource } from "@/lib/runOfShow/copySource";
import { StartFromPanel } from "./StartFromPanel";

const SUGGESTION: RunOfShowCopySource = {
  sheetId: "sheet-9",
  showDateId: "sd-9",
  date: "2026-03-07",
  venue: "Tempodrom, Halle 2",
  rowCount: 12,
};

function setup(over: Partial<React.ComponentProps<typeof StartFromPanel>> = {}) {
  const props = {
    suggestion: SUGGESTION as RunOfShowCopySource | null,
    hasOtherSources: true,
    onCopy: vi.fn(),
    onPick: vi.fn(),
    onStartBlank: vi.fn() as (() => void) | undefined,
    busy: false,
    ...over,
  };
  const view = renderWithProviders(<StartFromPanel {...props} />);
  return { props, ...view };
}

describe("StartFromPanel", () => {
  it("offers the suggestion with its date, venue and row count", () => {
    const { props } = setup();
    const button = screen.getByRole("button", { name: "Start from 07/03/2026 at Tempodrom, Halle 2" });
    expect(screen.getByText("Start from an earlier date")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    fireEvent.click(button);
    expect(props.onCopy).toHaveBeenCalledWith("sheet-9");
  });

  it("Pick another date calls onPick", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Pick another date" }));
    expect(props.onPick).toHaveBeenCalled();
  });

  it("hides Pick another date when there are no other sources", () => {
    setup({ hasOtherSources: false });
    expect(screen.queryByRole("button", { name: "Pick another date" })).not.toBeInTheDocument();
  });

  it("offers Pick a date when there is no suggestion but other sources", () => {
    setup({ suggestion: null });
    expect(screen.queryByRole("button", { name: /Start from/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pick a date" })).toBeInTheDocument();
  });

  it("Start blank only when onStartBlank is given", () => {
    const { props, unmount } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Start blank" }));
    expect(props.onStartBlank).toHaveBeenCalled();
    unmount();
    setup({ onStartBlank: undefined });
    expect(screen.queryByRole("button", { name: "Start blank" })).not.toBeInTheDocument();
  });

  it("with no sources reads like the empty state", () => {
    setup({ suggestion: null, hasOtherSources: false });
    expect(screen.getByText("Nothing is planned for this date yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start blank" })).toBeInTheDocument();
    expect(screen.queryByText("Start from an earlier date")).not.toBeInTheDocument();
  });

  it("renders nothing with no sources and no Start blank", () => {
    const { container } = setup({ suggestion: null, hasOtherSources: false, onStartBlank: undefined });
    expect(container).toBeEmptyDOMElement();
  });

  it("disables the actions while busy", () => {
    setup({ busy: true });
    expect(screen.getByRole("button", { name: /Start from/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pick another date" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Start blank" })).toBeDisabled();
  });
});
