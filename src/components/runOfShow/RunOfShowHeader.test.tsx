import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: () => ({ hasRole: () => true }), useEffectiveUserId: () => "u" }));
import { RunOfShowHeader } from "./RunOfShowHeader";

const base = {
  showTitle: "Gala Night",
  dateIso: "2026-03-14",
  venue: "Main Hall",
  sessions: [1] as (1 | 2 | 3)[],
  session: 1 as const,
  onSessionChange: vi.fn(),
  totalSeconds: 0,
  delta: null as never,
  anchor: null,
  plannedMinutes: null,
  rows: [],
};

const render = (extra: Partial<React.ComponentProps<typeof RunOfShowHeader>> = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <RunOfShowHeader {...base} {...extra} />
    </MemoryRouter>,
  );

describe("RunOfShowHeader", () => {
  it("names the rows left out of timing next to the total", () => {
    render({ totalSeconds: 1230, untimedCount: 2 });
    expect(screen.getByText(/rows not timed/).textContent).toBe("2 rows not timed");
  });

  it("shows the copied from line when given a label", () => {
    render({ copiedFromLabel: "Copied from Sat, 17 Jan 2026" });
    expect(screen.getByText("Copied from Sat, 17 Jan 2026")).toBeInTheDocument();
  });

  it("puts the note and the copied from label on one line", () => {
    render({ copiedFromLabel: "Copied from Sat", note: "Artists can read this." });
    const a = screen.getByText("Copied from Sat");
    const b = screen.getByText("Artists can read this.");
    expect(a.parentElement).toBe(b.parentElement);
  });

  it("shows no copied from line without a label", () => {
    render();
    expect(screen.queryByText(/Copied from/)).toBeNull();
  });

  it("puts the toolbar row under the title, with view controls left and actions right", () => {
    render({
      sessions: [1, 2],
      viewControls: <button type="button">Plan</button>,
      actions: <button type="button">Share</button>,
    });
    const toolbar = screen.getByTestId("run-of-show-toolbar");
    const title = screen.getByRole("heading", { name: "Gala Night" });
    // The toolbar follows the title block, so the title gets the full width.
    expect(title.compareDocumentPosition(toolbar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toolbar).not.toContainElement(title);
    const left = screen.getByTestId("run-of-show-toolbar-view");
    const right = screen.getByTestId("run-of-show-toolbar-actions");
    expect(left).toContainElement(screen.getAllByRole("tab")[0]);
    expect(left).toContainElement(screen.getByRole("button", { name: "Plan" }));
    expect(right).toContainElement(screen.getByRole("button", { name: "Share" }));
    expect(right.className).toContain("ml-auto");
  });

  it("keeps the toolbar on one line that scrolls sideways", () => {
    render({ actions: <button type="button">Share</button> });
    const toolbar = screen.getByTestId("run-of-show-toolbar");
    expect(toolbar.className).toContain("overflow-x-auto");
    expect(toolbar.className).not.toContain("flex-wrap");
  });

  it("renders no toolbar when there is nothing to put in it", () => {
    render();
    expect(screen.queryByTestId("run-of-show-toolbar")).toBeNull();
  });

  it("names the session switch for screen readers", () => {
    render({ sessions: [1, 2] });
    expect(screen.getByRole("tablist", { name: "Sessions" })).toBeInTheDocument();
  });

  it("renders actions without a session switch", () => {
    render({ actions: <button type="button">Extra</button> });
    expect(screen.getByRole("button", { name: "Extra" })).toBeInTheDocument();
    expect(screen.queryByTestId("run-of-show-toolbar-view")).toBeNull();
  });
});
