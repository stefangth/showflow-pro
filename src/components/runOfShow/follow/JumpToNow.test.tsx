import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { JumpToNow } from "./JumpToNow";

describe("JumpToNow", () => {
  it("is a solid Jump to now pill with a 14 px arrow", () => {
    const onClick = vi.fn();
    renderWithProviders(<JumpToNow onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Jump to now" });
    const icon = button.querySelector("svg")!;
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(button.className).toContain("[&_svg]:size-3.5");
    expect(button.className).not.toContain("[&_svg]:size-4");
    expect(button.className).toContain("bg-primary");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
