import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { openDemoChannel, type DemoChannel, type DemoMsg } from "@/lib/demo/channel";
import { render, screen } from "@/test/renderWithProviders";
import { useDemo } from "@/features/demo/DemoContext";
import { SEASON_HANDOVER } from "@/lib/demo/scenes";
import { ROUTES } from "@/config/app.config";
import type { DemoStateRow } from "@/data/demo";

// DemoContext (Phase 2) reads/writes demo_state via useDemoState/useUpdateDemoState
// (src/hooks/useDemo.ts), which bind the real supabase singleton. Mock those hooks
// (keeping useResetDemo mocked too, per the existing DemoBar.test.tsx pattern) so the
// provider's derived scene/mutation behavior is observable without a network dependency.
const updateMutate = vi.fn();
const resetMutate = vi.fn();
let demoStateRow: DemoStateRow | null = null;
let demoStateLoading = false;

vi.mock("@/hooks/useDemo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useDemo")>();
  return {
    ...actual,
    useResetDemo: () => ({ mutate: resetMutate, isPending: false }),
    useDemoState: () => ({ data: demoStateRow, isLoading: demoStateLoading }),
    useUpdateDemoState: () => ({ mutate: updateMutate, isPending: false }),
  };
});

const demoOrg = { id: "o1", name: "n", slug: "s", status: "active" as const, is_demo: true, org_kind: "production" as const, org_kind_set_at: null };

function Probe() {
  const { currentScene, simNow, prospectLabel, volume, goToScene, setProspectLabel, setVolume, reset } =
    useDemo();
  return (
    <div>
      <span data-testid="scene-id">{currentScene.id}</span>
      <span data-testid="sim-now">{simNow ?? "none"}</span>
      <span data-testid="prospect-label">{prospectLabel ?? "none"}</span>
      <span data-testid="volume">{volume}</span>
      <button onClick={() => goToScene("hire-order")}>go</button>
      <button onClick={() => goToScene("artists-side")}>go-artists-side</button>
      <button onClick={() => goToScene(SEASON_HANDOVER[0].id)}>go-first</button>
      <button onClick={() => goToScene("bogus")}>go-bogus</button>
      <button onClick={() => setProspectLabel("Acme Theatre")}>label</button>
      <button onClick={() => setVolume("small")}>volume-small</button>
      <button onClick={reset}>reset</button>
    </div>
  );
}

describe("DemoContext scene + sim-clock state", () => {
  beforeEach(() => {
    updateMutate.mockClear();
    resetMutate.mockClear();
    demoStateRow = null;
    demoStateLoading = false;
  });

  it("falls back to the first scene when current_scene_id is null", () => {
    render(<Probe />, { authOverrides: { currentOrg: demoOrg } });
    expect(screen.getByTestId("scene-id")).toHaveTextContent(SEASON_HANDOVER[0].id);
  });

  it("resolves currentScene from demo_state.current_scene_id", () => {
    demoStateRow = {
      org_id: "o1",
      volume: "full",
      prospect_label: "Acme Theatre",
      sim_now: "2026-08-17T10:00:00.000Z",
      current_scene_id: "hire-order",
      script_id: null,
      seeded_on: "2026-08-17",
      updated_at: "2026-08-17T00:00:00.000Z",
    };
    render(<Probe />, { authOverrides: { currentOrg: demoOrg } });
    expect(screen.getByTestId("scene-id")).toHaveTextContent("hire-order");
    expect(screen.getByTestId("sim-now")).toHaveTextContent("2026-08-17T10:00:00.000Z");
    expect(screen.getByTestId("prospect-label")).toHaveTextContent("Acme Theatre");
  });

  it("defaults volume to full when demo_state has no row", () => {
    render(<Probe />, { authOverrides: { currentOrg: demoOrg } });
    expect(screen.getByTestId("volume")).toHaveTextContent("full");
  });

  it("goToScene calls useUpdateDemoState's mutate with the new current_scene_id", () => {
    render(<Probe />, { authOverrides: { currentOrg: demoOrg } });
    fireEvent.click(screen.getByText("go"));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { current_scene_id: "hire-order" } });
  });

  it("goToScene navigates to the scene route and applies its persona", () => {
    const navigate = vi.fn();
    const setViewAsRole = vi.fn();
    render(<Probe />, { authOverrides: { currentOrg: demoOrg, setViewAsRole }, demoNavigate: navigate });
    fireEvent.click(screen.getByText("go-artists-side"));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { current_scene_id: "artists-side" } });
    expect(setViewAsRole).toHaveBeenCalledWith("artist");
    expect(navigate).toHaveBeenCalledWith(ROUTES.AVAILABILITY);
  });

  it("jumping backwards navigates too, and an admin scene clears the view-as role", () => {
    demoStateRow = {
      org_id: "o1", volume: "full", prospect_label: null, sim_now: null,
      current_scene_id: "hire-order", script_id: null, seeded_on: "2026-08-17",
      updated_at: "2026-08-17T00:00:00.000Z",
    };
    const navigate = vi.fn();
    const setViewAsRole = vi.fn();
    render(<Probe />, { authOverrides: { currentOrg: demoOrg, setViewAsRole }, demoNavigate: navigate });
    fireEvent.click(screen.getByText("go-first"));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { current_scene_id: SEASON_HANDOVER[0].id } });
    expect(setViewAsRole).toHaveBeenCalledWith(null);
    expect(navigate).toHaveBeenCalledWith(SEASON_HANDOVER[0].route);
  });

  it("goToScene ignores an unknown scene id", () => {
    const navigate = vi.fn();
    render(<Probe />, { authOverrides: { currentOrg: demoOrg }, demoNavigate: navigate });
    fireEvent.click(screen.getByText("go-bogus"));
    expect(updateMutate).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("setProspectLabel and setVolume update demo_state via useUpdateDemoState", () => {
    render(<Probe />, { authOverrides: { currentOrg: demoOrg } });
    fireEvent.click(screen.getByText("label"));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { prospect_label: "Acme Theatre" } });
    fireEvent.click(screen.getByText("volume-small"));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { volume: "small" } });
  });

  it("reset() no-ops while demo_state is still loading, then fires once loaded", () => {
    // Guard against reseeding a "small" org at the "full" fallback mid-load. The Reset
    // button is a new-prospect restart, so once loaded it also clears scene/clock/label.
    demoStateLoading = true;
    demoStateRow = {
      org_id: "o1",
      volume: "small",
      prospect_label: null,
      sim_now: null,
      current_scene_id: null,
      script_id: null,
      seeded_on: "2026-08-17",
      updated_at: "2026-08-17T00:00:00.000Z",
    };
    const { rerender } = render(<Probe />, { authOverrides: { currentOrg: demoOrg } });
    fireEvent.click(screen.getByText("reset"));
    expect(resetMutate).not.toHaveBeenCalled();

    demoStateLoading = false;
    rerender(<Probe />);
    fireEvent.click(screen.getByText("reset"));
    expect(resetMutate).toHaveBeenCalledWith(
      { orgId: "o1", volume: "small", resetState: true },
      expect.any(Object),
    );
  });

  it("mutations no-op without a current org", () => {
    render(<Probe />, { authOverrides: { currentOrg: null } });
    fireEvent.click(screen.getByText("go"));
    fireEvent.click(screen.getByText("label"));
    expect(updateMutate).not.toHaveBeenCalled();
  });
});

function PopoutProbe() {
  const { isPoppedOut, isPopoutWindow, goToScene } = useDemo();
  return (
    <div>
      <span data-testid="popped-out">{String(isPoppedOut)}</span>
      <span data-testid="popout-window">{String(isPopoutWindow)}</span>
      <button onClick={() => goToScene("artists-side")}>go-artists-side</button>
    </div>
  );
}

describe("DemoContext two-window mode", () => {
  const opened: DemoChannel[] = [];
  beforeEach(() => {
    updateMutate.mockClear();
    demoStateRow = null;
    window.history.pushState({}, "", "/today");
  });
  afterEach(() => {
    opened.splice(0).forEach((c) => c.close());
    window.history.pushState({}, "", "/");
  });
  function peer(onMessage: (m: DemoMsg) => void = () => {}) {
    const ch = openDemoChannel("o1", onMessage);
    opened.push(ch);
    return ch;
  }

  it("the app window hides its rail while a pop-out says it is open", async () => {
    render(<PopoutProbe />, { authOverrides: { currentOrg: demoOrg } });
    expect(screen.getByTestId("popped-out")).toHaveTextContent("false");
    const popout = peer();
    popout.post({ type: "popoutOpen" });
    await waitFor(() => expect(screen.getByTestId("popped-out")).toHaveTextContent("true"));
    popout.post({ type: "popoutClosed" });
    await waitFor(() => expect(screen.getByTestId("popped-out")).toHaveTextContent("false"));
  });

  it("the app window applies a page change and persona sent by the pop-out", async () => {
    const navigate = vi.fn();
    const setViewAsRole = vi.fn();
    render(<PopoutProbe />, { authOverrides: { currentOrg: demoOrg, setViewAsRole }, demoNavigate: navigate });
    const popout = peer();
    popout.post({ type: "viewAs", role: "artist" });
    popout.post({ type: "navigate", route: ROUTES.AVAILABILITY });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(ROUTES.AVAILABILITY));
    expect(setViewAsRole).toHaveBeenCalledWith("artist");
  });

  it("in the pop-out, picking a scene changes the app window, not the pop-out", async () => {
    window.history.pushState({}, "", ROUTES.DEMO_RUN_OF_SHOW);
    const navigate = vi.fn();
    const setViewAsRole = vi.fn();
    const seen: DemoMsg[] = [];
    peer((m) => seen.push(m));
    render(<PopoutProbe />, { authOverrides: { currentOrg: demoOrg, setViewAsRole }, demoNavigate: navigate });
    expect(screen.getByTestId("popout-window")).toHaveTextContent("true");
    fireEvent.click(screen.getByText("go-artists-side"));
    await waitFor(() =>
      expect(seen).toEqual(
        expect.arrayContaining([
          { type: "popoutOpen" },
          { type: "viewAs", role: "artist" },
          { type: "navigate", route: ROUTES.AVAILABILITY },
        ]),
      ),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(setViewAsRole).not.toHaveBeenCalled();
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { current_scene_id: "artists-side" } });
  });

  it("the pop-out answers the app window's ping, so a reloaded app window hides its rail again", async () => {
    window.history.pushState({}, "", ROUTES.DEMO_RUN_OF_SHOW);
    const seen: DemoMsg[] = [];
    const app = peer((m) => seen.push(m));
    render(<PopoutProbe />, { authOverrides: { currentOrg: demoOrg } });
    await waitFor(() => expect(seen).toContainEqual({ type: "popoutOpen" }));
    seen.length = 0;
    app.post({ type: "ping" });
    await waitFor(() => expect(seen).toContainEqual({ type: "popoutOpen" }));
  });
});

describe("DemoContext two-window language", () => {
  afterEach(() => window.history.pushState({}, "", "/"));

  it("the app window tells a new pop-out its language", async () => {
    window.history.pushState({}, "", "/today");
    const seen: DemoMsg[] = [];
    const popout = openDemoChannel("o1", (m) => seen.push(m));
    render(<PopoutProbe />, { authOverrides: { currentOrg: demoOrg } });
    popout.post({ type: "popoutOpen" });
    await waitFor(() => expect(seen).toContainEqual({ type: "lang", lang: "en" }));
    popout.close();
  });
});

describe("DemoContext dock back", () => {
  afterEach(() => window.history.pushState({}, "", "/"));

  it("refetches demo_state when the pop-out closes, so the docked rail shows its scene", async () => {
    window.history.pushState({}, "", "/today");
    const { queryClient } = render(<PopoutProbe />, { authOverrides: { currentOrg: demoOrg } });
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const popout = openDemoChannel("o1", () => {});
    popout.post({ type: "popoutClosed" });
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ["demo", "state"] }));
    popout.close();
  });
});

describe("DemoContext highlights", () => {
  function SceneProbe() {
    const { goToScene, reset } = useDemo();
    return (
      <div>
        <button onClick={() => goToScene("build-routing")}>go-routing</button>
        <button onClick={() => goToScene("leave-sandbox")}>go-leave</button>
        <button onClick={reset}>reset</button>
      </div>
    );
  }
  const seen: Array<{ type: string; detail: unknown }> = [];
  const onHighlight = (e: Event) => seen.push({ type: "highlight", detail: (e as CustomEvent).detail });
  const onClear = () => seen.push({ type: "clear", detail: null });

  beforeEach(async () => {
    const { DEMO_HIGHLIGHT_EVENT, DEMO_CLEAR_HIGHLIGHT_EVENT } = await import("@/lib/demo/events");
    seen.length = 0;
    demoStateRow = null;
    demoStateLoading = false;
    window.addEventListener(DEMO_HIGHLIGHT_EVENT, onHighlight);
    window.addEventListener(DEMO_CLEAR_HIGHLIGHT_EVENT, onClear);
  });
  afterEach(async () => {
    const { DEMO_HIGHLIGHT_EVENT, DEMO_CLEAR_HIGHLIGHT_EVENT } = await import("@/lib/demo/events");
    window.removeEventListener(DEMO_HIGHLIGHT_EVENT, onHighlight);
    window.removeEventListener(DEMO_CLEAR_HIGHLIGHT_EVENT, onClear);
  });

  it("goToScene dispatches the scene spot in the app window", () => {
    render(<SceneProbe />, { authOverrides: { currentOrg: demoOrg }, demoNavigate: vi.fn() });
    fireEvent.click(screen.getByText("go-routing"));
    expect(seen).toContainEqual({
      type: "highlight",
      detail: { spot: "bookings.needsYou", ids: [], label: null, kind: "scene" },
    });
  });

  it("goToScene on a spotless scene clears", () => {
    render(<SceneProbe />, { authOverrides: { currentOrg: demoOrg }, demoNavigate: vi.fn() });
    fireEvent.click(screen.getByText("go-leave"));
    expect(seen).toEqual([{ type: "clear", detail: null }]);
  });

  it("reset clears the highlight", () => {
    render(<SceneProbe />, { authOverrides: { currentOrg: demoOrg }, demoNavigate: vi.fn() });
    fireEvent.click(screen.getByText("reset"));
    expect(seen).toEqual([{ type: "clear", detail: null }]);
  });
});
