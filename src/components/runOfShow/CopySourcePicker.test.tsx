import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowCopySource } from "@/data/runOfShow";
import { CopySourcePicker } from "./CopySourcePicker";

const src = (over: Partial<RunOfShowCopySource>): RunOfShowCopySource => ({
  sheetId: "sh-x",
  showDateId: "sd-x",
  date: "2026-01-17",
  venue: "Tempodrom",
  status: "fully_filled",
  rowCount: 12,
  suggested: false,
  ...over,
});
const A = src({ sheetId: "sh-a", date: "2026-03-01", venue: "Arena" });
const B = src({ sheetId: "sh-b", date: "2026-01-17", venue: "Tempodrom" });

describe("CopySourcePicker keyboard", () => {
  it("moves with ArrowDown and picks with Enter", async () => {
    const onPick = vi.fn();
    renderWithProviders(<CopySourcePicker sources={[A, B]} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick another date" }));
    const input = await screen.findByRole("combobox", { name: "Dates with a running order" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(B);
  });

  it("picks the first source with Enter alone", async () => {
    const onPick = vi.fn();
    renderWithProviders(<CopySourcePicker sources={[A, B]} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick another date" }));
    const input = await screen.findByRole("combobox", { name: "Dates with a running order" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(A);
  });

  it("filters the list by venue", async () => {
    renderWithProviders(<CopySourcePicker sources={[A, B]} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick another date" }));
    const input = await screen.findByRole("combobox", { name: "Dates with a running order" });
    fireEvent.change(input, { target: { value: "tempo" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });
});
