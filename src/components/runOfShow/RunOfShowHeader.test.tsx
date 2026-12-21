import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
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
  it("names the rows left out of timing in the plan card", () => {
    render({ totalSeconds: 1230, untimedCount: 2 });
    expect(screen.getByText(/rows not timed/).textContent).toBe("2 rows not timed");
  });

  it("shows the copied from line and who can read the sheet in the plan card", () => {
    render({
      copiedFromLabel: "Copied from Sat, 17 Jan 2026",
      access: { text: "Booked people can read this sheet", readable: true },
    });
    const card = screen.getByTestId("plan-card");
    expect(card).toHaveTextContent("Copied from Sat, 17 Jan 2026");
    expect(card).toHaveTextContent("Booked people can read this sheet");
  });

  it("shows no copied from line without a label", () => {
    render();
    expect(screen.queryByText(/Copied from/)).toBeNull();
  });

  it("is one compact row from the top: back icon, title, date and venue, then the actions", () => {
    render({
      sessions: [1, 2],
      viewControls: <button type="button">Plan</button>,
      actions: <button type="button">Share</button>,
    });
    const toolbar = screen.getByTestId("run-of-show-toolbar");
    const title = screen.getByRole("heading", { level: 1, name: "Gala Night" });
    expect(title.className).toContain("text-title");
    expect(toolbar).toContainElement(title);
    expect(toolbar).toContainElement(screen.getByRole("link", { name: "Back to dates" }));
    expect(screen.getByTestId("run-of-show-title")).toHaveTextContent("Main Hall");
    const right = screen.getByTestId("run-of-show-toolbar-actions");
    expect(screen.getByTestId("run-of-show-toolbar-view")).toContainElement(screen.getByRole("button", { name: "Plan" }));
    expect(right).toContainElement(screen.getByRole("button", { name: "Share" }));
    expect(right.className).toContain("ml-auto");
  });

  it("has no eyebrow above the title", () => {
    render();
    expect(screen.queryByText("Run of show")).toBeNull();
    expect(screen.getByTestId("run-of-show-toolbar").querySelector("[class*='uppercase']")).toBeNull();
  });

  it("keeps the actions on one line that scrolls sideways", () => {
    render({ actions: <button type="button">Share</button> });
    expect(screen.getByTestId("run-of-show-toolbar-actions").className).toContain("overflow-x-auto");
  });

  it("opens the guide from an icon button", () => {
    const onToggle = vi.fn();
    render({ guide: { open: false, onToggle } });
    const button = screen.getByRole("button", { name: "Guide" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalled();
  });

  it("shows the live bar in place of the plan card", () => {
    render({ live: <div>Live bar</div> });
    expect(screen.getByText("Live bar")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-card")).toBeNull();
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
  describe("sticky toolbar", () => {
    /** Puts the line above the toolbar at `top` and tells the page it scrolled. */
    function scrollTo(top: number) {
      const sentinel = screen.getByTestId("run-of-show-toolbar-band").previousElementSibling as HTMLElement;
      sentinel.getBoundingClientRect = () => ({ top, bottom: top }) as DOMRect;
      act(() => {
        document.dispatchEvent(new Event("scroll"));
      });
    }
    const sticky = {
      stickyToolbar: true,
      anchor: "19:30",
      plannedMinutes: 90,
      sessions: [1, 2] as (1 | 2 | 3)[],
      viewControls: <button type="button">Plan</button>,
      actions: (
        <>
          <span data-fold-hide="">
            <button type="button">Replace</button>
          </span>
          <button type="button">Share</button>
        </>
      ),
    };

    it("sticks to the top of the page, and folds nothing in while it sits under the title", () => {
      render(sticky);
      const band = screen.getByTestId("run-of-show-toolbar-band");
      expect(band.className).toContain("sticky");
      scrollTo(200);
      expect(band).not.toHaveAttribute("data-stuck");
      expect(screen.queryByTestId("run-of-show-toolbar-folded")).toBeNull();
      expect(screen.getByRole("button", { name: "Plan" })).toBeInTheDocument();
    });

    it("once stuck, keeps the title, date and venue, folds in the plan, and keeps the actions", () => {
      render(sticky);
      scrollTo(-40);
      const band = screen.getByTestId("run-of-show-toolbar-band");
      expect(band).toHaveAttribute("data-stuck", "true");
      expect(band).toContainElement(screen.getByRole("heading", { name: "Gala Night" }));
      expect(band).toHaveTextContent("Main Hall");
      expect(band).toContainElement(screen.getByTestId("run-of-show-toolbar-folded"));
      expect(screen.getByTestId("plan-strip-folded")).toHaveTextContent("19:30 start");
      expect(screen.getByTestId("plan-strip-folded")).toHaveTextContent("1:30:00 planned");
      expect(screen.getByTestId("plan-strip-folded")).toHaveTextContent("21:00 end");
      expect(screen.queryByRole("button", { name: "Plan" })).toBeNull();
      expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    });

    it("stays put without stickyToolbar (the live bar is the stuck band)", () => {
      render({ ...sticky, stickyToolbar: false });
      expect(screen.getByTestId("run-of-show-toolbar-band").className).not.toContain("sticky");
    });
  });
});
