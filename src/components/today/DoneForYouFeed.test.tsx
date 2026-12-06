import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@/test/renderWithProviders";
import { DoneForYouFeed } from "./DoneForYouFeed";
import type { FeedRow } from "@/lib/autopilot/today";

function aBookRow(overrides: Partial<FeedRow> = {}): FeedRow {
  return {
    id: "book:d2",
    kind: "book",
    count: 1,
    names: "Anna K.",
    show: "Faust",
    date: "21 Jul",
    at: "Mon 08:00",
    affordance: "undo",
    bookingIds: ["b1"],
    allConfirmed: false,
    ...overrides,
  };
}

function anAskRow(overrides: Partial<FeedRow> = {}): FeedRow {
  return aBookRow({ id: "ask:d1:1", kind: "ask", count: 3, names: "", bookingIds: [], ...overrides });
}

const baseProps = {
  producerConfirmation: true,
  canBook: true,
  canAsk: true,
  sinceLabel: "Friday",
  onAction: vi.fn(),
};

describe("DoneForYouFeed: just arrived", () => {
  it("marks nothing as just now on first render", () => {
    render(<DoneForYouFeed {...baseProps} feed={[anAskRow()]} />);
    expect(screen.queryByText("Just now")).not.toBeInTheDocument();
  });

  it("marks a new row as just now, and only that row", () => {
    const { rerender } = render(<DoneForYouFeed {...baseProps} feed={[anAskRow()]} />);
    rerender(<DoneForYouFeed {...baseProps} feed={[aBookRow(), anAskRow()]} />);

    const pill = screen.getByText("Just now");
    const newRow = screen.getByText(/Anna K\. said yes to Faust/).closest("[data-feed-row]");
    const oldRow = screen.getByText(/Asked 3/).closest("[data-feed-row]");
    expect(newRow).toContainElement(pill);
    expect(newRow?.className).toContain("arrive");
    expect(oldRow).not.toContainElement(pill);
    expect(oldRow?.className).not.toContain("arrive");
  });
});

describe("DoneForYouFeed: book copy follows booking status", () => {
  it("says Booked for confirmed acceptances in Classic flow", () => {
    render(<DoneForYouFeed {...baseProps} feed={[aBookRow({ allConfirmed: true })]} />);
    expect(screen.getByText(/^Booked Anna K\. onto Faust, 21 Jul\./)).toBeInTheDocument();
    expect(screen.queryByText(/Book them/)).not.toBeInTheDocument();
  });

  it("still asks the producer to book acceptances that are only held", () => {
    render(<DoneForYouFeed {...baseProps} feed={[aBookRow({ allConfirmed: false })]} />);
    expect(screen.getByText(/Anna K\. said yes to Faust, 21 Jul\. Book them/)).toBeInTheDocument();
  });
});

describe("DoneForYouFeed: demo anchors", () => {
  it("every row is an anchor, but only a row that just arrived carries its booking ids", () => {
    // A cue's highlight matches by id: an older row about the same booking (the ask
    // before the yes) must not light up with the row the cue just produced.
    const old = anAskRow({ bookingIds: ["b1"] });
    const { container, rerender } = render(<DoneForYouFeed {...baseProps} feed={[old]} />);
    expect(container.querySelector('[data-demo-anchor="today.feed"]')).not.toBeNull();
    expect(container.querySelector('[data-demo-anchor="today.feedRow"]')).not.toBeNull();
    expect(container.querySelector("[data-demo-ids]")).toBeNull();

    rerender(<DoneForYouFeed {...baseProps} feed={[aBookRow({ bookingIds: ["b1", "b2"] }), old]} />);
    const withIds = container.querySelectorAll('[data-demo-anchor="today.feedRow"][data-demo-ids]');
    expect(withIds).toHaveLength(1);
    expect(withIds[0].getAttribute("data-demo-ids")).toBe("b1 b2");
    expect(withIds[0].textContent).toMatch(/said yes/);
  });
});
