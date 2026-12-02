import { describe, it, expect } from "vitest";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { AutomaticCastPill } from "./AutomaticCastPill";

describe("AutomaticCastPill", () => {
  it("shows the Automatic pill while the team syncs", () => {
    renderWithProviders(<AutomaticCastPill autoSync />);
    expect(screen.getByText("Automatic")).toBeInTheDocument();
  });

  it("renders nothing once the team is manual", () => {
    const { container } = renderWithProviders(<AutomaticCastPill autoSync={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is a focusable tooltip trigger on its own", () => {
    renderWithProviders(<AutomaticCastPill autoSync />);
    expect(screen.getByText("Automatic").closest("[tabindex]")).toHaveAttribute("tabindex", "0");
  });

  it("is not focusable inside an interactive parent", () => {
    renderWithProviders(
      <button type="button">
        <AutomaticCastPill autoSync inInteractive />
      </button>,
    );
    expect(screen.getByRole("button").querySelector("[tabindex]")).toBeNull();
    expect(screen.getByText("Automatic")).toBeInTheDocument();
  });
});
