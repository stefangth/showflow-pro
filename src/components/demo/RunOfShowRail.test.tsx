import { useEffect, useLayoutEffect, useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { render, screen } from "@/test/renderWithProviders";
import { RunOfShowRail } from "@/components/demo/RunOfShowRail";
import { DemoOpsError, type DemoStateRow } from "@/data/demo";
import type { AuthContextType } from "@/features/auth/AuthContext";

import i18n from "@/i18n";
import {
  DEMO_CLEAR_HIGHLIGHT_EVENT,
  DEMO_HIGHLIGHT_EVENT,
  DEMO_OPEN_NOTIFICATIONS_EVENT,
  DEMO_SHOW_SEND_EVENT,
} from "@/lib/demo/events";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

// RunOfShowRail (like DemoBar) reads demo_state through DemoContext, which binds the real
// useDemoState/useUpdateDemoState/useRunCue/useResetDemo hooks (src/hooks/useDemo.ts) to the
// real supabase singleton. Mock those four so DemoContext's derived scene/cue/mutation logic
// runs for real while the network calls are stubbed — same pattern as DemoBar.test.tsx and
// DemoContext.test.tsx.
const updateMutate = vi.fn();
const runCueMutate = vi.fn();
const resetMutate = vi.fn();
let demoStateRow: DemoStateRow | null;

vi.mock("@/hooks/useDemo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useDemo")>();
  return {
    ...actual,
    useResetDemo: () => ({ mutate: resetMutate, isPending: false }),
    useDemoState: () => ({ data: demoStateRow, isLoading: false }),
    useUpdateDemoState: () => ({ mutate: updateMutate, isPending: false }),
    useRunCue: () => ({ mutate: runCueMutate, isPending: false }),
  };
});

// The rail resolves a cue's rows through this data function and the shared client; stub the
// function (not the client) so the highlight it relays is observable.
const fetchCueHighlightIds = vi.fn();
vi.mock("@/data/demo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/data/demo")>();
  // Default to no ids, so tests that only run a cue need not stub it.
  return { ...actual, fetchCueHighlightIds: (...args: unknown[]) => fetchCueHighlightIds(...args) ?? Promise.resolve([]) };
});

const DEMO_ORG = { id: "o1", name: "n", slug: "s", status: "active" as const, is_demo: true, org_kind: "production" as const, org_kind_set_at: null };

const demoNavigate = vi.fn();

function renderRail(currentOrg: AuthContextType["currentOrg"] = DEMO_ORG) {
  return render(
    <MemoryRouter>
      <RunOfShowRail />
    </MemoryRouter>,
    { authOverrides: { currentOrg }, demoNavigate },
  );
}

describe("RunOfShowRail", () => {
  afterEach(async () => {
    try {
      localStorage.removeItem("showflow.lang.v1");
    } catch {
      /* storage unavailable: nothing to reset */
    }
    await i18n.changeLanguage("en");
  });

  beforeEach(() => {
    updateMutate.mockClear();
    demoNavigate.mockClear();
    runCueMutate.mockReset();
    resetMutate.mockClear();
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.info).mockClear();
    // Scene 03 ("holds-expire"): three cues, next scene is "artists-side".
    demoStateRow = {
      org_id: "o1",
      volume: "full",
      prospect_label: null,
      sim_now: null,
      current_scene_id: "holds-expire",
      script_id: null,
      seeded_on: "2026-08-17",
      updated_at: "2026-08-17T00:00:00.000Z",
    };
  });

  it("shows English scene copy and toast when the app forces English over a stored German preference", async () => {
    // Boot as a browser stored on German: i18next starts German, the preference says German.
    localStorage.setItem("showflow.lang.v1", "de");
    await i18n.changeLanguage("de");
    // Mirrors AppLayout when language_packages is off: a layout effect forces the runtime to
    // English without touching the stored preference, and re-runs once entitlements finish
    // loading (its deps change). The first run precedes the provider's passive effects, and
    // the provider's [lang] effect then pushes the stored German back; the re-run is what
    // settles on English, by which point the provider is subscribed to languageChanged.
    function ForceEnglish() {
      const [loaded, setLoaded] = useState(false);
      useEffect(() => setLoaded(true), []);
      useLayoutEffect(() => {
        if (i18n.language !== "en") void i18n.changeLanguage("en");
      }, [loaded]);
      return null;
    }
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 1 }));
    render(
      <MemoryRouter>
        <ForceEnglish />
        <RunOfShowRail />
      </MemoryRouter>,
      { authOverrides: { currentOrg: DEMO_ORG } },
    );
    expect(screen.getByText("Two offers run out at 17:00")).toBeInTheDocument();
    expect(screen.queryByText(/Vormerkungen laufen/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Artist accepts/i }));
    expect(toast.success).toHaveBeenCalledWith("Done: Artist accepts");
  });

  it("asks the bell to open when drop notifications lands rows", () => {
    const listener = vi.fn();
    window.addEventListener(DEMO_OPEN_NOTIFICATIONS_EVENT, listener);
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 3 }));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Drop notifications/i }));
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(DEMO_OPEN_NOTIFICATIONS_EVENT, listener);
  });

  it("does not open the bell when drop notifications changed nothing", () => {
    const listener = vi.fn();
    window.addEventListener(DEMO_OPEN_NOTIFICATIONS_EVENT, listener);
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 0, reason: "already_done" }));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Drop notifications/i }));
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(DEMO_OPEN_NOTIFICATIONS_EVENT, listener);
  });

  it("issue cue success toasts the order and offers Open the contract and Open the email", () => {
    demoStateRow = { ...demoStateRow!, current_scene_id: "hire-order" };
    runCueMutate.mockImplementation((_args, opts) =>
      opts?.onSuccess?.({ affected: 1, orderId: "ord-1", orderNo: "HO-2026-0042", recipientName: "Mara Lindqvist" }),
    );
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Issue contract/i }));

    expect(toast.success).toHaveBeenCalledWith(
      "Sent HO-2026-0042 to Mara Lindqvist.",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Open the contract" }),
        cancel: expect.objectContaining({ label: "Open the email" }),
      }),
    );
    const opts = vi.mocked(toast.success).mock.calls[0][1] as unknown as {
      action: { onClick: (e: { preventDefault: () => void }) => void };
      cancel: { onClick: () => void };
    };
    const listener = vi.fn();
    window.addEventListener(DEMO_SHOW_SEND_EVENT, listener);
    opts.cancel.onClick();
    expect(listener).toHaveBeenCalledTimes(1);
    // The event names the issued order so the outbox opens that send, not just the newest.
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ orderNo: "HO-2026-0042" });
    window.removeEventListener(DEMO_SHOW_SEND_EVENT, listener);

    // The contract button keeps the toast up so the email stays one click away.
    const preventDefault = vi.fn();
    opts.action.onClick({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(demoNavigate).toHaveBeenCalledWith("/contracts/ord-1");
  });

  it("issue cue rings the outbox with the email the artist got", async () => {
    demoStateRow = { ...demoStateRow!, current_scene_id: "hire-order" };
    const listener = vi.fn();
    window.addEventListener(DEMO_HIGHLIGHT_EVENT, listener);
    runCueMutate.mockImplementation((_args, opts) =>
      opts?.onSuccess?.({ affected: 1, orderId: "ord-1", orderNo: "HO-2026-0042", recipientName: "Mara Lindqvist" }),
    );
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Issue contract/i }));
    await waitFor(() => expect(listener).toHaveBeenCalled());
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toMatchObject({
      spot: "demo.outbox",
      label: "The email Mara Lindqvist got",
    });
    window.removeEventListener(DEMO_HIGHLIGHT_EVENT, listener);
  });

  it("fill cue points at the contracts and offers See contracts", async () => {
    demoStateRow = { ...demoStateRow!, current_scene_id: "hire-order" };
    const listener = vi.fn();
    window.addEventListener(DEMO_HIGHLIGHT_EVENT, listener);
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 4 }));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Fill the date/i }));

    expect(toast.success).toHaveBeenCalledWith(
      "Date filled. The contracts draft themselves.",
      expect.objectContaining({ action: expect.objectContaining({ label: "See contracts" }) }),
    );
    await waitFor(() => expect(listener).toHaveBeenCalled());
    // The menu item carries no row ids, so the highlight must not narrow by them.
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toMatchObject({
      spot: "nav.contracts",
      ids: [],
      label: "Contracts drafted here",
    });
    window.removeEventListener(DEMO_HIGHLIGHT_EVENT, listener);

    const opts = vi.mocked(toast.success).mock.calls[0][1] as unknown as { action: { onClick: () => void } };
    opts.action.onClick();
    expect(demoNavigate).toHaveBeenCalledWith("/contracts");
  });

  it("renders nothing outside a demo org", () => {
    const { container } = renderRail({ ...DEMO_ORG, is_demo: false, org_kind: "production" as const, org_kind_set_at: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing with no active org", () => {
    const { container } = renderRail(null);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the active scene's Say talk track", () => {
    renderRail();
    expect(screen.getByText(/Watch her say yes/i)).toBeInTheDocument();
  });

  it("shows the progress counter", () => {
    renderRail();
    expect(screen.getByText("3 / 7")).toBeInTheDocument();
  });

  it("renders one button per cue on the active scene", () => {
    renderRail();
    expect(screen.getByText("Artist accepts")).toBeInTheDocument();
    expect(screen.getByText("Run clock to 17:00")).toBeInTheDocument();
    expect(screen.getByText("Drop notifications")).toBeInTheDocument();
  });

  it("clicking a cue button calls runCue(cueId)", () => {
    renderRail();
    fireEvent.click(screen.getByText("Artist accepts"));
    expect(runCueMutate).toHaveBeenCalledWith(
      { orgId: "o1", cueId: "artist_accepts_offer", lang: "en" },
      expect.any(Object),
    );
  });

  it("shows a pending state and disables the cue buttons while a cue is in flight", () => {
    // The mock's mutate never settles (no onSettled call), so pendingCue stays set:
    // the clicked cue reports aria-busy and every cue button is disabled meanwhile.
    renderRail();
    const clicked = screen.getByRole("button", { name: /Artist accepts/i });
    fireEvent.click(clicked);
    expect(clicked).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: /Drop notifications/i })).toBeDisabled();
  });

  it("surfaces a success toast and marks the cue done when the cue resolves", () => {
    // Drive the mutation's onSuccess so the rail's success affordance runs.
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 1 }));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Artist accepts/i }));
    expect(toast.success).toHaveBeenCalledWith("Done: Artist accepts");
  });

  it("shows an info toast and no checkmark when a cue changed nothing", () => {
    runCueMutate.mockImplementation((_args, opts) => {
      opts?.onSuccess?.({ affected: 0, reason: "already_done" });
      opts?.onSettled?.();
    });
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Artist accepts/i }));
    expect(toast.info).toHaveBeenCalledWith("Artist accepts already ran. Reset the demo to run it again.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Artist accepts/i }).querySelector("svg")).toBeNull();
  });

  it("names the prior cue when issue_hire_order runs first", () => {
    demoStateRow = { ...demoStateRow!, current_scene_id: "hire-order" };
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 0, reason: "needs_prior_cue" }));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Issue contract/i }));
    expect(toast.info).toHaveBeenCalledWith('Run "Fill the date" first, then Issue contract.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("translates an issue cue that hits an unlinked draft and marks it failed", async () => {
    demoStateRow = { ...demoStateRow!, current_scene_id: "hire-order" };
    runCueMutate.mockImplementation((_args, opts) => {
      opts?.onError?.(new DemoOpsError("Edge Function returned a non-2xx status code", "draft_not_issuable"));
      opts?.onSettled?.();
    });
    renderRail();
    const btn = screen.getByRole("button", { name: /Issue contract/i });
    fireEvent.click(btn);
    expect(toast.error).toHaveBeenCalledWith(
      "This contract has no artist linked, so it can't be sent. Reset the demo to start fresh.",
    );
    expect(btn).toHaveClass("border-destructive");
    expect(within(btn).getByText(/click to retry/i)).toBeInTheDocument();
  });

  it("shows the German copy for an unlinked draft in a German demo", async () => {
    localStorage.setItem("showflow.lang.v1", "de");
    await i18n.changeLanguage("de");
    try {
      demoStateRow = { ...demoStateRow!, current_scene_id: "hire-order" };
      runCueMutate.mockImplementation((_args, opts) => {
        opts?.onError?.(new DemoOpsError("Edge Function returned a non-2xx status code", "draft_not_issuable"));
        opts?.onSettled?.();
      });
      renderRail();
      fireEvent.click(screen.getByRole("button", { name: /Engagementvertrag ausstellen/i }));
      // The contract noun comes from VocabularyBridge, which this harness does not mount.
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(
          /^Für diesen \S+ ist kein Artist hinterlegt, also kann er nicht verschickt werden\. Setz die Demo zurück, um neu zu starten\.$/,
        ),
      );
    } finally {
      localStorage.removeItem("showflow.lang.v1");
      await i18n.changeLanguage("en");
    }
  });

  it("marks the cue failed (retryable) and toasts the error when it rejects", () => {
    // Drive onError + onSettled: the rail records the inline failed state, clears pending,
    // and owns the error toast (useRunCue no longer toasts), so it fires exactly once here.
    runCueMutate.mockImplementation((_args, opts) => {
      opts?.onError?.(new Error("boom"));
      opts?.onSettled?.();
    });
    renderRail();
    const btn = screen.getByRole("button", { name: /Artist accepts/i });
    fireEvent.click(btn);
    expect(toast.error).toHaveBeenCalledWith("boom");
    // Inline failed affordance: destructive styling + sr-only retry hint; pending cleared so
    // the button is enabled and clickable again.
    expect(btn).toHaveClass("border-destructive");
    expect(btn).toHaveAttribute("aria-busy", "false");
    expect(btn).not.toBeDisabled();
    expect(within(btn).getByText(/click to retry/i)).toBeInTheDocument();

    // Retrying clears the failed mark and re-invokes the mutation.
    runCueMutate.mockImplementation(() => {}); // second attempt stays pending
    fireEvent.click(btn);
    expect(runCueMutate).toHaveBeenCalledTimes(2);
    expect(btn).not.toHaveClass("border-destructive");
  });

  it("clicking Next scene calls goToScene with the next scene id", () => {
    renderRail();
    fireEvent.click(screen.getByText("Next scene"));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { current_scene_id: "artists-side" } });
  });

  it("prospect-label input change on blur calls setProspectLabel", () => {
    renderRail();
    const input = screen.getByPlaceholderText(/prospect/i);
    fireEvent.change(input, { target: { value: "Acme Theatre" } });
    fireEvent.blur(input);
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { prospect_label: "Acme Theatre" } });
  });

  it("switching volume asks to confirm, then reseeds at the chosen volume", () => {
    renderRail();
    // The volume toggle wipes+reseeds, so it opens a confirmation first: nothing fires yet.
    fireEvent.click(screen.getByText("Small"));
    expect(updateMutate).not.toHaveBeenCalled();
    expect(resetMutate).not.toHaveBeenCalled();

    // Confirming reseeds at the chosen volume; resetState is omitted so the rep keeps place.
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /switch and reseed/i }));
    expect(updateMutate).toHaveBeenCalledWith({ orgId: "o1", patch: { volume: "small" } });
    expect(resetMutate).toHaveBeenCalledWith({ orgId: "o1", volume: "small" }, expect.anything());
  });

  it("renders nothing for a non-admin member of a demo org", () => {
    // Mirrors DemoBar: the rail exposes cue/reset controls, so a non-admin member
    // (whose role switcher would flip effectiveHasRole client-side) must not see it.
    const { container } = render(
      <MemoryRouter>
        <RunOfShowRail />
      </MemoryRouter>,
      { authOverrides: { roles: ["producer"], currentOrg: DEMO_ORG } },
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("disables Next scene on the final scene", () => {
    demoStateRow = {
      org_id: "o1",
      volume: "full",
      prospect_label: null,
      sim_now: null,
      current_scene_id: "leave-sandbox",
      script_id: null,
      seeded_on: "2026-08-17",
      updated_at: "2026-08-17T00:00:00.000Z",
    };
    renderRail();
    expect(screen.getByText("Next scene").closest("button")).toBeDisabled();
  });

  describe("pop-out", () => {
    afterEach(() => {
      vi.restoreAllMocks();
      window.history.pushState({}, "", "/");
    });

    it("opens the run of show in its own window and hides the docked rail", async () => {
      const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
      renderRail();
      fireEvent.click(screen.getByRole("button", { name: /Pop out/i }));
      expect(open).toHaveBeenCalledWith("/demo/run-of-show", "showflow-run-of-show", expect.stringContaining("popup"));
      expect(screen.queryByText("Run of show")).not.toBeInTheDocument();
    });

    it("says so when the browser blocks the window, and keeps the rail", () => {
      vi.spyOn(window, "open").mockReturnValue(null);
      renderRail();
      fireEvent.click(screen.getByRole("button", { name: /Pop out/i }));
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/blocked/i));
      expect(screen.getByText("Run of show")).toBeInTheDocument();
    });

    it("in its own window, offers Dock back instead of Pop out", async () => {
      window.history.pushState({}, "", "/demo/run-of-show");
      const close = vi.spyOn(window, "close").mockImplementation(() => {});
      render(
        <MemoryRouter>
          <RunOfShowRail variant="window" />
        </MemoryRouter>,
        { authOverrides: { currentOrg: DEMO_ORG } },
      );
      expect(screen.queryByRole("button", { name: /Pop out/i })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Dock back/i }));
      await waitFor(() => expect(close).toHaveBeenCalled());
    });
  });
});

describe("RunOfShowRail highlights", () => {
  const highlights: unknown[] = [];
  let clears = 0;
  const onHighlight = (e: Event) => highlights.push((e as CustomEvent).detail);
  const onClear = () => {
    clears += 1;
  };

  beforeEach(() => {
    highlights.length = 0;
    clears = 0;
    runCueMutate.mockReset();
    fetchCueHighlightIds.mockReset();
    demoStateRow = {
      org_id: "o1", volume: "full", prospect_label: null, sim_now: null,
      current_scene_id: "holds-expire", script_id: null, seeded_on: "2026-08-17",
      updated_at: "2026-08-17T00:00:00.000Z",
    };
    window.addEventListener(DEMO_HIGHLIGHT_EVENT, onHighlight);
    window.addEventListener(DEMO_CLEAR_HIGHLIGHT_EVENT, onClear);
  });
  afterEach(() => {
    window.removeEventListener(DEMO_HIGHLIGHT_EVENT, onHighlight);
    window.removeEventListener(DEMO_CLEAR_HIGHLIGHT_EVENT, onClear);
  });

  it("a successful cue relays a highlight with ids", async () => {
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 1 }));
    fetchCueHighlightIds.mockResolvedValue(["b1", "d1"]);
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Artist accepts/i }));
    await waitFor(() =>
      expect(highlights).toContainEqual({
        spot: "today.feedRow",
        ids: expect.arrayContaining(["b1", "d1"]),
        label: "Changed by: Artist accepts",
        kind: "cue",
      }),
    );
    expect(fetchCueHighlightIds).toHaveBeenCalledWith(expect.anything(), "o1", "artist_accepts_offer");
    expect(screen.getByText("On screen")).toBeInTheDocument();
  });

  it("a cue that changed nothing relays no highlight", async () => {
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 0, reason: "already_done" }));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Artist accepts/i }));
    await Promise.resolve();
    expect(fetchCueHighlightIds).not.toHaveBeenCalled();
    expect(highlights).toHaveLength(0);
  });

  it("Clear relays clearHighlight and hides the line", async () => {
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 1 }));
    fetchCueHighlightIds.mockResolvedValue([]);
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Artist accepts/i }));
    await waitFor(() => expect(screen.getByText("On screen")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clears).toBe(1);
    expect(screen.queryByText("On screen")).not.toBeInTheDocument();
  });

  it("id lookup failure still highlights the spot", async () => {
    runCueMutate.mockImplementation((_args, opts) => opts?.onSuccess?.({ affected: 1 }));
    fetchCueHighlightIds.mockRejectedValue(new Error("boom"));
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Run clock to 17:00/i }));
    await waitFor(() =>
      expect(highlights).toContainEqual({ spot: "today.atRisk", ids: [], label: "Changed by: Run clock to 17:00", kind: "cue" }),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("picking a scene with a spot shows it on screen", () => {
    renderRail();
    fireEvent.click(screen.getByRole("button", { name: /Work the dates board/i }));
    expect(screen.getByText("On screen")).toBeInTheDocument();
  });
});
