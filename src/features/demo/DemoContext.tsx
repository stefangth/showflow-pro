import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRuntimeLang } from "@/features/i18n/useRuntimeLang";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/AuthContext";
import { ROUTES, type AppRole } from "@/config/app.config";
import { isDemoOrg } from "@/features/demo/demoAccess";
import { DEMO_RESET_REFETCH_MS, useDemoState, useResetDemo, useUpdateDemoState } from "@/hooks/useDemo";
import { DEMO_POPOUT_WINDOW_NAME, openDemoChannel, type DemoChannel, type DemoMsg } from "@/lib/demo/channel";
import {
  DEMO_CLEAR_HIGHLIGHT_EVENT,
  DEMO_HIGHLIGHT_EVENT,
  DEMO_OPEN_NOTIFICATIONS_EVENT,
  DEMO_SHOW_SEND_EVENT,
  type DemoHighlightDetail,
  type DemoShowSendDetail,
} from "@/lib/demo/events";
import { scriptFor, type Scene } from "@/lib/demo/scenes";
import { useOrgKind } from "@/hooks/useOrgKind";

/** Persist the "demo bar hidden" flag so hide/show survives a page reload —
 *  mirroring how EditorContext persists its editor-mode flag. Keyed PER ORG so hiding
 *  the bar in one demo org doesn't hide it in another. Guarded so SSR or a
 *  storage-blocked browser degrades to the default (bar shown) rather than throwing. */
const DEMO_BAR_HIDDEN_KEY_PREFIX = "showflow_demo_bar_hidden";

function barHiddenKey(orgId: string | null | undefined): string {
  return `${DEMO_BAR_HIDDEN_KEY_PREFIX}:${orgId ?? ""}`;
}

function readBarHidden(orgId: string | null | undefined): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(barHiddenKey(orgId)) === "true";
  } catch {
    return false;
  }
}

function writeBarHidden(orgId: string | null | undefined, hidden: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (hidden) window.localStorage.setItem(barHiddenKey(orgId), "true");
    else window.localStorage.removeItem(barHiddenKey(orgId));
  } catch {
    // Storage unavailable (private mode, quota) — the in-memory flag still works
    // for this session; only cross-reload persistence is lost.
  }
}

interface DemoContextType {
  isDemoOrg: boolean;
  isBarHidden: boolean;
  hideBar: () => void;
  showBar: () => void;
  /** The season-handover demo script, in order. */
  scenes: Scene[];
  /** The scene the demo_state row points at, falling back to the first scene. */
  currentScene: Scene;
  /** The simulated "now" the rep has walked the clock to, or null if untouched. */
  simNow: string | null;
  /** The Berlin day the demo data was last seeded (`YYYY-MM-DD`), or null while loading. */
  seededOn: string | null;
  /** The prospect's org name, as typed into the rail for this run. */
  prospectLabel: string | null;
  volume: "small" | "full";
  goToScene: (id: string) => void;
  setProspectLabel: (label: string) => void;
  setVolume: (v: "small" | "full") => void;
  setRole: (role: AppRole | null) => void;
  reset: () => void;
  isResetting: boolean;
  /** This window IS the pop-out (`ROUTES.DEMO_SCRIPT`). */
  isPopoutWindow: boolean;
  /** App window only: a pop-out is open, so the rail and operator controls stay hidden here. */
  isPoppedOut: boolean;
  /** Open the demo script in its own window. Returns false when the browser blocked it. */
  popOut: () => boolean;
  /** Pop-out only: close it (after pending writes land) and bring the rail back into the app window. */
  dockBack: () => Promise<void>;
  /** Make something happen in the shared app window: directly when this is the app
   *  window, over the channel when this is the pop-out. */
  relay: (msg: DemoMsg) => void;
  /** The persona the shared app window is showing (null = the real admin view). In the
   *  pop-out this is the last one it relayed, since it cannot read the other window. */
  appRole: AppRole | null;
}

/** Longest Dock back waits for pending demo_state writes before closing the pop-out. */
const DOCK_BACK_WAIT_MS = 3000;

function isPopoutPath(): boolean {
  return typeof window !== "undefined" && window.location.pathname === ROUTES.DEMO_SCRIPT;
}

const DemoContext = createContext<DemoContextType | undefined>(undefined);

export function DemoProvider({ children, navigate }: { children: ReactNode; navigate: (to: string) => void }) {
  const { currentOrg, setViewAsRole, viewAsRole } = useAuth();
  const demo = isDemoOrg(currentOrg);
  const orgId = currentOrg?.id ?? null;
  // Sport demos get the sport season, so the rail reads in sport words too.
  const scenes = scriptFor(useOrgKind());
  // Lazy-init from this org's localStorage flag so a hidden bar stays hidden across
  // reloads. Unlike EditorContext's mode flag, this is not access-gated, so the
  // initializer is safe: there is no "identity not yet loaded" first render to miss.
  const [isBarHidden, setBarHidden] = useState<boolean>(() => readBarHidden(orgId));
  // Re-read the per-org flag when the active org changes, so a bar hidden in org A does
  // not carry its hidden state into org B (each org keeps its own flag). Adjust-during-
  // render on the org transition instead of a setState-in-effect.
  const [prevOrgId, setPrevOrgId] = useState(orgId);
  if (orgId !== prevOrgId) {
    setPrevOrgId(orgId);
    setBarHidden(readBarHidden(orgId));
  }
  const resetMut = useResetDemo();
  const updateDemoState = useUpdateDemoState();
  const qc = useQueryClient();

  // Two-window mode (see src/lib/demo/channel.ts). The pop-out never applies a message
  // itself; the app window applies what the pop-out relays.
  const [isPopoutWindow] = useState(isPopoutPath);
  const [isPoppedOut, setPoppedOut] = useState(false);
  const channelRef = useRef<DemoChannel | null>(null);
  const [relayedRole, setRelayedRole] = useState<AppRole | null>(null);
  const { i18n } = useTranslation();
  const lang = useRuntimeLang();
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  const applyInApp = useCallback(
    (msg: DemoMsg) => {
      switch (msg.type) {
        case "navigate":
          navigate(msg.route);
          // The pop-out saved a new scene to demo_state: refetch it here too, so the
          // rail shows the right scene when it docks back.
          void qc.invalidateQueries({ queryKey: ["demo", "state"] });
          return;
        case "viewAs":
          setViewAsRole(msg.role);
          return;
        case "openNotifications":
          window.dispatchEvent(new CustomEvent(DEMO_OPEN_NOTIFICATIONS_EVENT));
          return;
        case "showSend":
          window.dispatchEvent(
            new CustomEvent<DemoShowSendDetail>(DEMO_SHOW_SEND_EVENT, { detail: { orderNo: msg.orderNo } }),
          );
          return;
        case "highlight": {
          const { type: _type, ...detail } = msg;
          window.dispatchEvent(new CustomEvent<DemoHighlightDetail>(DEMO_HIGHLIGHT_EVENT, { detail }));
          return;
        }
        case "clearHighlight":
          window.dispatchEvent(new CustomEvent(DEMO_CLEAR_HIGHLIGHT_EVENT));
          return;
        case "refresh":
          // Same backstop as a local reset: refetch now and once the realtime burst is over.
          void qc.invalidateQueries();
          setTimeout(() => void qc.invalidateQueries(), DEMO_RESET_REFETCH_MS);
          return;
        case "popoutOpen":
          setPoppedOut(true);
          return;
        case "popoutClosed":
          setPoppedOut(false);
          void qc.invalidateQueries({ queryKey: ["demo", "state"] });
          return;
        case "ping":
        case "lang":
          return;
      }
    },
    [navigate, setViewAsRole, qc],
  );
  // Read through a ref so the channel is not reopened (and the pop-out does not
  // announce close/open) every time a callback identity changes.
  const applyRef = useRef(applyInApp);
  useEffect(() => {
    applyRef.current = applyInApp;
  }, [applyInApp]);

  useEffect(() => {
    if (!demo || !orgId) return;
    const ch = openDemoChannel(orgId, (msg) => {
      if (!isPopoutWindow) {
        // Tell a (re)opened pop-out which language the prospect is seeing.
        if (msg.type === "popoutOpen") ch.post({ type: "lang", lang: langRef.current });
        return applyRef.current(msg);
      }
      if (msg.type === "ping") ch.post({ type: "popoutOpen" });
      if (msg.type === "lang" && i18n.language !== msg.lang) void i18n.changeLanguage(msg.lang);
    });
    channelRef.current = ch;
    if (!isPopoutWindow) {
      // After a reload of the app window: is a pop-out already open?
      ch.post({ type: "ping" });
      return () => {
        ch.close();
        channelRef.current = null;
      };
    }
    ch.post({ type: "popoutOpen" });
    const bye = () => ch.post({ type: "popoutClosed" });
    window.addEventListener("pagehide", bye);
    return () => {
      window.removeEventListener("pagehide", bye);
      bye();
      ch.close();
      channelRef.current = null;
    };
  }, [demo, orgId, isPopoutWindow, i18n]);

  // The app window switched language while a pop-out is open: follow it there too.
  useEffect(() => {
    if (!isPopoutWindow && isPoppedOut) channelRef.current?.post({ type: "lang", lang });
  }, [isPopoutWindow, isPoppedOut, lang]);

  const relay = useCallback(
    (msg: DemoMsg) => {
      if (msg.type === "viewAs") setRelayedRole(msg.role);
      if (isPopoutWindow) channelRef.current?.post(msg);
      else applyRef.current(msg);
    },
    [isPopoutWindow],
  );

  const popOut = useCallback(() => {
    const win = window.open(ROUTES.DEMO_SCRIPT, DEMO_POPOUT_WINDOW_NAME, "popup,width=400,height=860");
    if (!win) return false;
    setPoppedOut(true);
    return true;
  }, []);

  const dockBack = useCallback(async () => {
    // Closing the window cancels in-flight requests: let a just-picked scene (or any
    // other demo_state write) land first, so the docked rail refetches the right one.
    const deadline = Date.now() + DOCK_BACK_WAIT_MS;
    while (qc.isMutating() > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    channelRef.current?.post({ type: "popoutClosed" });
    window.close();
  }, [qc]);
  // Only demo orgs carry a demo_state row — gate the read so switching to (or
  // starting on) a non-demo org never fires a demo_state query for it.
  const { data: demoState, isLoading: demoStateLoading } = useDemoState(demo ? currentOrg?.id ?? null : null);

  const volume: "small" | "full" = demoState?.volume ?? "full";
  const simNow = demoState?.sim_now ?? null;
  const seededOn = demoState?.seeded_on ?? null;
  const prospectLabel = demoState?.prospect_label ?? null;
  const currentScene = useMemo(
    () => scenes.find((s) => s.id === demoState?.current_scene_id) ?? scenes[0],
    [scenes, demoState?.current_scene_id],
  );

  const reset = useCallback(() => {
    // Don't reset until demo_state has loaded: `volume` falls back to "full" while
    // the query is in flight, so a reset fired mid-load would reseed a "small" org
    // at "full". Once loaded, `volume` reflects the stored value.
    if (!currentOrg || demoStateLoading) return;
    relay({ type: "clearHighlight" });
    // The Reset button restarts the walkthrough for a fresh prospect, so it also
    // clears the rep's scene position, sim clock, and prospect label (resetState:
    // true) — unlike the rail's volume toggle, which reseeds data but keeps place.
    resetMut.mutate(
      { orgId: currentOrg.id, volume, resetState: true },
      {
        onSuccess: () => {
          toast.success("Demo reset");
          // From the pop-out, the shared app window has to refetch too.
          if (isPopoutWindow) relay({ type: "refresh" });
        },
        onError: (e: Error) => toast.error(e.message),
      },
    );
  }, [currentOrg, resetMut, volume, demoStateLoading, isPopoutWindow, relay]);

  // Picking a scene does all three things the rep needs: record it, put the rep in that
  // scene's persona, and open its page, so cue buttons never fire at a page the prospect
  // is not looking at. An admin scene clears the view-as role (the real view) rather than
  // impersonating 'admin', which would strip a super-admin's god-mode.
  const goToScene = useCallback(
    (id: string) => {
      if (!currentOrg) return;
      const scene = scenes.find((s) => s.id === id);
      if (!scene) return;
      updateDemoState.mutate({ orgId: currentOrg.id, patch: { current_scene_id: id } });
      // relay: the persona and the page change in the shared app window, also when
      // the scene is picked in the pop-out.
      relay({ type: "viewAs", role: scene.persona === "admin" ? null : scene.persona });
      relay({ type: "navigate", route: scene.route });
      // Point at what the scene is about (the spotlight waits for the page to render).
      relay(
        scene.spot
          ? { type: "highlight", spot: scene.spot, ids: [], label: null, kind: "scene" }
          : { type: "clearHighlight" },
      );
    },
    [currentOrg, scenes, updateDemoState, relay],
  );

  const setProspectLabel = useCallback(
    (label: string) => {
      if (!currentOrg) return;
      updateDemoState.mutate({ orgId: currentOrg.id, patch: { prospect_label: label } });
    },
    [currentOrg, updateDemoState],
  );

  const setVolume = useCallback(
    (v: "small" | "full") => {
      if (!currentOrg) return;
      updateDemoState.mutate({ orgId: currentOrg.id, patch: { volume: v } });
    },
    [currentOrg, updateDemoState],
  );

  const setRole = useCallback((role: AppRole | null) => relay({ type: "viewAs", role }), [relay]);

  const value: DemoContextType = {
    isDemoOrg: demo,
    isBarHidden,
    hideBar: useCallback(() => {
      setBarHidden(true);
      writeBarHidden(orgId, true);
    }, [orgId]),
    showBar: useCallback(() => {
      setBarHidden(false);
      writeBarHidden(orgId, false);
    }, [orgId]),
    scenes,
    currentScene,
    simNow,
    seededOn,
    prospectLabel,
    volume,
    goToScene,
    setProspectLabel,
    setVolume,
    setRole,
    reset,
    isResetting: resetMut.isPending,
    isPopoutWindow,
    isPoppedOut,
    popOut,
    dockBack,
    relay,
    appRole: isPopoutWindow ? relayedRole : viewAsRole,
  };
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used within DemoProvider");
  return ctx;
}
