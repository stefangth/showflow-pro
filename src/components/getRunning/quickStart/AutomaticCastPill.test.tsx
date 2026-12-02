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
});
