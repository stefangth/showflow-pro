import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { EligibilityEditor, type EligibilityEditorProps } from "./EligibilityEditor";

const base: EligibilityEditorProps = {
  cities: [{ id: "city-b", name: "Berlin" }, { id: "city-hh", name: "Hamburg" }],
  cityId: "city-b",
  onCityChange: vi.fn(),
  casts: [{ id: "c1", name: "Cast 1" }, { id: "c2", name: "Cast 2" }, { id: "c3", name: "Cast 3" }],
  inheritedCastIds: new Set(["c1"]),
  overrideCastIds: new Set(["c3"]),
  onToggleCast: vi.fn(),
  cityName: "Berlin",
  skillsSection: <div data-testid="skills" />,
  eligibleCount: 14,
  onDone: vi.fn(),
};

describe("EligibilityEditor", () => {
  it("renders an inherited cast checked, disabled and labelled from the city", () => {
    render(<EligibilityEditor {...base} />);
    const box = screen.getByRole("checkbox", { name: "Cast 1" });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    expect(screen.getByText("from Berlin")).toBeInTheDocument();
  });

  it("says where inherited casts are changed, only when there are any", () => {
    const { unmount } = render(<EligibilityEditor {...base} />);
    expect(screen.getByText(/go to Settings/)).toBeInTheDocument();
    unmount();
    render(<EligibilityEditor {...base} inheritedCastIds={new Set()} />);
    expect(screen.queryByText(/go to Settings/)).not.toBeInTheDocument();
  });

  it("toggles an extra cast", () => {
    const onToggleCast = vi.fn();
    render(<EligibilityEditor {...base} onToggleCast={onToggleCast} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Cast 2" }));
    expect(onToggleCast).toHaveBeenCalledWith("c2", true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Cast 3" }));
    expect(onToggleCast).toHaveBeenCalledWith("c3", false);
  });

  it("changes the city", async () => {
    const onCityChange = vi.fn();
    render(<EligibilityEditor {...base} onCityChange={onCityChange} />);
    fireEvent.click(screen.getByRole("combobox", { name: "City" }));
    fireEvent.click(await screen.findByRole("option", { name: "Hamburg" }));
    expect(onCityChange).toHaveBeenCalledWith("city-hh");
    fireEvent.click(screen.getByRole("combobox", { name: "City" }));
    fireEvent.click(await screen.findByRole("option", { name: "None" }));
    expect(onCityChange).toHaveBeenCalledWith(null);
  });

  it("shows the count and closes on Done", () => {
    const onDone = vi.fn();
    render(<EligibilityEditor {...base} onDone={onDone} />);
    expect(screen.getByText("14 artists can be asked")).toBeInTheDocument();
    expect(screen.getByTestId("skills")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("hides the count while it is unknown", () => {
    render(<EligibilityEditor {...base} eligibleCount={null} />);
    expect(screen.queryByText(/can be asked/)).not.toBeInTheDocument();
  });
});
