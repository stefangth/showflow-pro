import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowTemplate } from "@/data/runOfShow";
import { TemplatePicker } from "./TemplatePicker";

const tpl = (over: Partial<RunOfShowTemplate>): RunOfShowTemplate => ({
  id: "t-x",
  name: "Template",
  description: null,
  rowCount: 34,
  totalSeconds: 7800,
  columnLabels: ["Light", "Sound"],
  defaultShowId: null,
  usedOn: 0,
  updatedAt: "2026-12-01T10:00:00Z",
  ...over,
});
const A = tpl({ id: "a", name: "Gala evening" });
const B = tpl({ id: "b", name: "Matinee", rowCount: 2, totalSeconds: 90, columnLabels: [] });

describe("TemplatePicker", () => {
  it("renders a pressed tile for the selection and names it on the action", () => {
    const onStart = vi.fn();
    renderWithProviders(<TemplatePicker templates={[A, B]} selectedId="a" onSelect={vi.fn()} onStart={onStart} />);
    expect(screen.getByRole("group", { name: "Templates" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Gala evening/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Matinee/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("34 rows")).toBeInTheDocument();
    expect(screen.getByText("2:10:00")).toBeInTheDocument();
    expect(screen.getByText("2 rows")).toBeInTheDocument();
    expect(screen.getByText("1:30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start from Gala evening" }));
    expect(onStart).toHaveBeenCalledWith(A);
  });

  it("selects a tile on click", () => {
    const onSelect = vi.fn();
    renderWithProviders(<TemplatePicker templates={[A, B]} selectedId="a" onSelect={onSelect} onStart={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Matinee/ }));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("has no action without a selection and disables everything when asked", () => {
    const { unmount } = renderWithProviders(
      <TemplatePicker templates={[A]} selectedId={null} onSelect={vi.fn()} onStart={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: /Start from/ })).toBeNull();
    unmount();
    renderWithProviders(<TemplatePicker templates={[A]} selectedId="a" onSelect={vi.fn()} onStart={vi.fn()} disabled />);
    expect(screen.getByRole("button", { name: /^Gala evening/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Start from Gala evening" })).toBeDisabled();
  });
});
