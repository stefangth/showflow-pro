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

  it("puts the session switch and the extra actions in one container", () => {
    render({ sessions: [1, 2], extraActions: <button type="button">Extra</button> });
    const extra = screen.getByRole("button", { name: "Extra" });
    const tab = screen.getAllByRole("tab")[0];
    const container = extra.parentElement as HTMLElement;
    expect(container).toContainElement(tab);
    expect(container.className).toContain("flex");
  });

  it("names the session switch for screen readers", () => {
    render({ sessions: [1, 2] });
    expect(screen.getByRole("tablist", { name: "Sessions" })).toBeInTheDocument();
  });

  it("renders extra actions without a session switch", () => {
    render({ extraActions: <button type="button">Extra</button> });
    expect(screen.getByRole("button", { name: "Extra" })).toBeInTheDocument();
  });
});
