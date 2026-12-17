import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { AUTOMATIC, INHERIT, TimeZonePicker } from "./TimeZonePicker";

async function open() {
  fireEvent.click(screen.getByRole("combobox"));
  return screen.findByPlaceholderText(/search/i);
}

describe("TimeZonePicker", () => {
  it("shows Automatic with the detected city", () => {
    renderWithProviders(<TimeZonePicker value={AUTOMATIC} onChange={() => {}} automaticZone="Europe/Lisbon" />);
    expect(screen.getByRole("combobox")).toHaveTextContent(/Automatic:.*Lisbon/);
  });

  it("shows Same as workspace with the inherited city", () => {
    renderWithProviders(<TimeZonePicker value={INHERIT} onChange={() => {}} inheritZone="Europe/Berlin" />);
    expect(screen.getByRole("combobox")).toHaveTextContent(/Same as workspace:.*Berlin/);
  });

  it("finds a zone by city search and returns its IANA id", async () => {
    const onChange = vi.fn();
    renderWithProviders(<TimeZonePicker value="Europe/Berlin" onChange={onChange} />);
    fireEvent.change(await open(), { target: { value: "New York" } });
    fireEvent.click(await screen.findByText("New York"));
    expect(onChange).toHaveBeenCalledWith("America/New_York");
  });

  it("returns AUTOMATIC and INHERIT for the two special rows", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <TimeZonePicker value="Europe/Berlin" onChange={onChange} automaticZone="Europe/Lisbon" inheritZone="Europe/Berlin" />,
    );
    await open();
    fireEvent.click(screen.getByText(/^Automatic$/));
    expect(onChange).toHaveBeenLastCalledWith(AUTOMATIC);
    await open();
    fireEvent.click(screen.getByText(/^Same as workspace$/));
    expect(onChange).toHaveBeenLastCalledWith(INHERIT);
  });
});
