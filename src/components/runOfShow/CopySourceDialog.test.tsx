import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowCopySource } from "@/lib/runOfShow/copySource";
import { CopySourceDialog } from "./CopySourceDialog";

const SOURCES: RunOfShowCopySource[] = [
  { sheetId: "a", showDateId: "sd-a", date: "2026-03-07", venue: "Tempodrom", rowCount: 12 },
  { sheetId: "b", showDateId: "sd-b", date: "2026-02-01", venue: null, rowCount: 1 },
];

describe("CopySourceDialog", () => {
  it("lists the sources in the given order with date, venue and row count", () => {
    renderWithProviders(<CopySourceDialog open onOpenChange={vi.fn()} sources={SOURCES} onSelect={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Copy from another date")).toBeInTheDocument();
    const options = within(dialog).getAllByRole("button").filter((b) => b.dataset.sheetId);
    expect(options.map((o) => o.dataset.sheetId)).toEqual(["a", "b"]);
    expect(options[0]).toHaveTextContent("07/03/2026");
    expect(options[0]).toHaveTextContent("Tempodrom");
    expect(options[0]).toHaveTextContent("12 rows");
    expect(options[1]).toHaveTextContent("No venue");
    expect(options[1]).toHaveTextContent("1 row");
  });

  it("selecting a source calls onSelect with its sheet id", () => {
    const onSelect = vi.fn();
    renderWithProviders(<CopySourceDialog open onOpenChange={vi.fn()} sources={SOURCES} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Tempodrom/ }));
    expect(onSelect).toHaveBeenCalledWith("a");
  });

  it("renders nothing when closed", () => {
    renderWithProviders(<CopySourceDialog open={false} onOpenChange={vi.fn()} sources={SOURCES} onSelect={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
