import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { render, screen } from "@/test/renderWithProviders";
import type { WaitingDate } from "@/lib/autopilot/today";
import { WaitingDateCard } from "./WaitingDateCard";

const item: WaitingDate = {
  kind: "waiting", showDateId: "date-9", date: "2026-09-03", title: "Hamlet, Abend",
  where: "Odeon", daysOut: 9, asksOut: 4, partsOpen: 1,
};

describe("WaitingDateCard", () => {
  it("says what it is waiting for and offers no action but opening the date", () => {
    const onOpenDate = vi.fn();
    render(<WaitingDateCard item={item} onOpenDate={onOpenDate} />);

    expect(screen.getByText("Waiting on answers")).toBeInTheDocument();
    expect(screen.getByText("Hamlet, Abend · Odeon")).toBeInTheDocument();
    expect(screen.getByText("4 asks are out for 1 open part. Nothing to do until they are answered.")).toBeInTheDocument();

    // Two buttons: the explainer for "Waiting on answers" and the one action.
    expect(screen.getAllByRole("button")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Open the date" }));
    expect(onOpenDate).toHaveBeenCalledWith(item);
  });

  it("uses the singular for one ask", () => {
    render(<WaitingDateCard item={{ ...item, asksOut: 1, partsOpen: 1 }} onOpenDate={vi.fn()} />);
    expect(screen.getByText("1 ask is out for 1 open part. Nothing to do until it is answered.")).toBeInTheDocument();
  });
});
