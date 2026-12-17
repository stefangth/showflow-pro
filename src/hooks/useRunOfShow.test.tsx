import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import i18n from "@/i18n";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { supabase } from "@/integrations/supabase/client";
import {
  useRunOfShow,
  useRunOfShowMutation,
  useCopyRunOfShow,
  useSetRunOfShowCell,
  useSetRunOfShowRowDuration,
  useSetRunOfShowRowKind,
  useRunOfShowCopySources,
  useRunOfShowSheetDate,
  useRunOfShowShareLinks,
  useCreateRunOfShowShareLink,
  useRevokeRunOfShowShareLink,
  useRunOfShowPublicSnapshot,
  useRunOfShowVersionState,
  useRunOfShowTemplates,
  useRunOfShowTemplateDates,
  useRunOfShowSegments,
  useSaveRunOfShowTemplate,
  useUpdateRunOfShowTemplate,
  useSetRunOfShowTemplateDefault,
  useDeleteRunOfShowTemplate,
  useCopyRunOfShowFromTemplate,
  useSaveRunOfShowSegment,
  useRenameRunOfShowSegment,
  useDeleteRunOfShowSegment,
  useInsertRunOfShowSegment,
  PUBLIC_SNAPSHOT_POLL_MS,
} from "./useRunOfShow";

describe("useRunOfShowMutation errors", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  it("toasts the translated message, not the raw database message", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const { result } = renderHookWithProviders(() =>
      useRunOfShowMutation(() => Promise.reject({ message: "run_of_show_row_limit" })),
    );
    await act(async () => {
      result.current.mutate(undefined);
    });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowLimit"));
    expect(spy.mock.calls[0][0]).not.toContain("run_of_show_row_limit");
    expect(spy.mock.calls[0][0]).toBe("This sheet is full. Remove a row before adding another.");
  });

  it("falls back to the generic message for an unknown error", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const { result } = renderHookWithProviders(() =>
      useRunOfShowMutation(() => Promise.reject(new Error("boom"))),
    );
    await act(async () => {
      result.current.mutate(undefined);
    });
    await waitFor(() => expect(spy).toHaveBeenCalledWith("Something went wrong. Try again."));
  });
});

describe("useCopyRunOfShow", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  let rpcSpy: ReturnType<typeof vi.spyOn>;
  const run = async (error: { message: string }) => {
    const fake = createFakeSupabase({ "rpc:copy_run_of_show": { data: null, error: error as unknown as Error } });
    rpcSpy = vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result } = renderHookWithProviders(() => useCopyRunOfShow());
    await act(async () => {
      result.current.mutate({ showDateId: "t", sourceSheetId: "s", replace: true });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  };

  it("does not toast copyNotEmpty, the caller handles it", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_target_not_empty" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("refreshes the run-of-show prefix after copyNotEmpty, but not after other errors", async () => {
    vi.spyOn(toast, "error").mockImplementation(() => "");
    const fake = createFakeSupabase({
      "rpc:copy_run_of_show": { data: null, error: { message: "run_of_show_copy_target_not_empty" } as unknown as Error },
    });
    vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result, queryClient } = renderHookWithProviders(() => useCopyRunOfShow());
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      result.current.mutate({ showDateId: "t", sourceSheetId: "s", replace: false });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(inv).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
  });

  it("toasts every other error through the i18n path", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_source_not_found" });
    expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.copySourceGone"));
  });

  it("calls copy_run_of_show with the target, source and replace flag", async () => {
    vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_target_not_empty" });
    expect(rpcSpy).toHaveBeenCalledWith("copy_run_of_show", {
      p_show_date: "t",
      p_source_sheet: "s",
      p_replace: true,
    });
  });
});

describe("useRunOfShowCopySources", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stays disabled without a date id", () => {
    const rpc = vi.spyOn(supabase, "rpc");
    const { result } = renderHookWithProviders(() => useRunOfShowCopySources(null));
    expect(result.current.fetchStatus).toBe("idle");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("loads the sources for a date under the run-of-show key", async () => {
    const fake = createFakeSupabase({ "rpc:run_of_show_copy_sources": { data: [], error: null } });
    const rpc = vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result, queryClient } = renderHookWithProviders(() => useRunOfShowCopySources("sd-1"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith("run_of_show_copy_sources", { p_show_date: "sd-1" });
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "copy-sources", "sd-1"]);
  });
});

describe("useRunOfShowSheetDate", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stays disabled without a sheet id", () => {
    const { result } = renderHookWithProviders(() => useRunOfShowSheetDate(null));
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("uses the run-of-show sheet-date key shape", () => {
    const { queryClient } = renderHookWithProviders(() => useRunOfShowSheetDate("sh-1"));
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "sheet-date", "sh-1"]);
  });
});

describe("row mutations that the server answers with forbidden", () => {
  const SHEET = { id: "s1", show_date_id: "d1", columns: [] };
  const sheetRow = (id: string) => ({
    id,
    sheet_id: "s1",
    kind: "item",
    title: "",
    duration_seconds: 300,
    cells: {},
    position: 0,
    run_of_show_row_artists: [],
  });
  const KEY = ["run-of-show", "date", "d1"];

  const cases = [
    {
      name: "cell",
      rpc: "rpc:set_run_of_show_cell",
      use: () => useSetRunOfShowCell("d1"),
      args: { rowId: "r1", key: "audio", value: "x" },
    },
    {
      name: "duration",
      rpc: "rpc:set_run_of_show_row_duration",
      use: () => useSetRunOfShowRowDuration("d1"),
      args: { rowId: "r1", durationSeconds: 90 },
    },
    {
      name: "kind",
      rpc: "rpc:set_run_of_show_row_kind",
      use: () => useSetRunOfShowRowKind("d1"),
      args: { rowId: "r1", kind: "note" as const },
    },
  ];

  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  /** The server as it is after the refetch; `error` answers the mutation RPC. */
  function serve(rpc: string, error: { message: string }, sheet: unknown, rowIds: string[]) {
    const fake = createFakeSupabase({
      [rpc]: { data: null, error: error as unknown as Error },
      run_of_show_sheets: { data: sheet, error: null },
      run_of_show_rows: { data: rowIds.map(sheetRow), error: null },
    });
    vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    vi.spyOn(supabase, "from").mockImplementation(((t: string) =>
      (fake as unknown as { from: (t: string) => unknown }).from(t)) as never);
    return fake;
  }
  const sheetReads = (fake: ReturnType<typeof createFakeSupabase>) =>
    fake.calls.filter((c) => c.table === "run_of_show_sheets" && c.method === "from").length;

  describe.each(cases)("$name", ({ rpc, use, args }) => {
    const forbidden = { message: "run_of_show_forbidden" };

    /** The mutation next to the page's own sheet query, loaded before the edit is made. */
    const mount = async () => {
      const hook = renderHookWithProviders(() => ({
        m: (use as () => { mutate: (a: unknown) => void })(),
        sheet: useRunOfShow("d1"),
      }));
      await waitFor(() => expect(hook.result.current.sheet.isSuccess).toBe(true));
      return hook;
    };
    const fire = (hook: Awaited<ReturnType<typeof mount>>) =>
      act(async () => {
        hook.result.current.m.mutate(args);
      });

    it("toasts rowGone once when the refetched sheet no longer has the row", async () => {
      const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
      const fake = serve(rpc, forbidden, SHEET, ["r9"]);
      const hook = await mount();
      const readsBefore = sheetReads(fake);
      await fire(hook);
      await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1));
      expect(toastSpy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowGone"));
      expect(sheetReads(fake)).toBeGreaterThan(readsBefore);
    });

    it("toasts rowGone when the row was already absent from the cache", async () => {
      const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
      serve(rpc, forbidden, SHEET, []);
      const hook = await mount();
      expect(hook.queryClient.getQueryData<{ rows: unknown[] }>(KEY)?.rows).toEqual([]);
      await fire(hook);
      await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1));
      expect(toastSpy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowGone"));
    });

    it("toasts rowGone when the sheet itself is gone", async () => {
      const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
      serve(rpc, forbidden, SHEET, ["r1"]);
      const hook = await mount();
      // the sheet is deleted on the server after it was first loaded
      serve(rpc, forbidden, null, []);
      await fire(hook);
      await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1));
      expect(toastSpy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowGone"));
    });

    it("keeps the forbidden message after a refetch that still shows the row", async () => {
      const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
      const fake = serve(rpc, forbidden, SHEET, ["r1"]);
      const hook = await mount();
      const readsBefore = sheetReads(fake);
      await fire(hook);
      await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1));
      expect(toastSpy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.forbidden"));
      expect(sheetReads(fake)).toBeGreaterThan(readsBefore);
    });

    it("still toasts when the caller unmounted before the error landed", async () => {
      const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
      serve(rpc, forbidden, SHEET, ["r1"]);
      const hook = await mount();
      // the row is deleted on the server, then the user navigates away mid-save
      serve(rpc, forbidden, SHEET, ["r9"]);
      await act(async () => {
        hook.result.current.m.mutate(args);
        hook.unmount();
      });
      await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1));
      expect(toastSpy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowGone"));
    });

    it("toasts any other error exactly once and does not refetch the sheet", async () => {
      const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
      const fake = serve(rpc, { message: "run_of_show_row_limit" }, SHEET, ["r1"]);
      const hook = await mount();
      const readsBefore = sheetReads(fake);
      await fire(hook);
      await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1));
      expect(toastSpy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowLimit"));
      expect(sheetReads(fake)).toBe(readsBefore);
    });
  });
});

describe("share link hooks", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  const useFakeFns = (answer: unknown) => {
    const invoke = vi.fn(async () => answer);
    // `supabase.functions` is a getter that builds a client per access, so spy on the getter.
    vi.spyOn(supabase, "functions", "get").mockReturnValue({ invoke } as never);
    return invoke;
  };

  it("stays disabled without a sheet and uses the share-links key", () => {
    const { result } = renderHookWithProviders(() => useRunOfShowShareLinks(null));
    expect(result.current.fetchStatus).toBe("idle");
    const { queryClient } = renderHookWithProviders(() => useRunOfShowShareLinks("s1"));
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "share-links", "s1"]);
  });

  it("create and revoke bust the run-of-show prefix", async () => {
    useFakeFns({ data: { ok: true, link: { id: "l1", token: "t", expires_at: "x" } }, error: null });
    const { result, queryClient } = renderHookWithProviders(() => ({
      create: useCreateRunOfShowShareLink(),
      revoke: useRevokeRunOfShowShareLink(),
    }));
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      await result.current.create.mutateAsync({ sheetId: "s1" });
      await result.current.revoke.mutateAsync({ linkId: "l1" });
    });
    expect(inv).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
    expect(inv).toHaveBeenCalledTimes(2);
  });

  it("toasts the translated too_many_links message", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    useFakeFns({ data: null, error: { context: { json: async () => ({ error: "too_many_links" }) } } });
    const { result } = renderHookWithProviders(() => useCreateRunOfShowShareLink());
    await act(async () => {
      result.current.mutate({ sheetId: "s1" });
    });
    await waitFor(() => expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.tooManyLinks")));
  });

  describe("useRunOfShowPublicSnapshot", () => {
    const liveBlock = (state: "idle" | "live" | "paused" | "ended", serverNow = "2026-12-20T19:45:00.000Z") => ({
      state,
      currentPosition: state === "live" || state === "paused" ? 1 : null,
      currentStartedAt: null,
      pausedAt: null,
      pausedSeconds: null,
      showStartedAt: null,
      plannedStartAt: null,
      plannedEndAt: null,
      endedAt: null,
      serverNow,
    });
    const sheet = (state: "idle" | "live" | "paused" | "ended" = "idle", serverNow?: string) => ({
      kind: "sheet",
      show: { program: "Revue", subProgram: null },
      date: "2026-12-20",
      timeZone: "Europe/Berlin",
      venue: null,
      sessions: [],
      columns: [],
      rows: [],
      live: liveBlock(state, serverNow),
      updatedAt: "2026-12-20T10:00:00.000Z",
      orgKind: "production",
      allowGerman: false,
    });
    const snap = sheet();
    const rateLimited = (retryAfter?: string) => ({
      data: null,
      error: {
        context: {
          status: 429,
          headers: new Headers(retryAfter ? { "Retry-After": retryAfter } : {}),
          json: async () => ({ ok: false, reason: "rate_limited" }),
        },
      },
    });
    const liveInterval = (queryClient: ReturnType<typeof renderHookWithProviders>["queryClient"]) => {
      const query = queryClient.getQueryCache().getAll()[0];
      const fn = query.observers[0].options.refetchInterval as (q: unknown) => number | false;
      return fn(query);
    };
    const refusal = (reason: string, status: number) => ({
      data: null,
      error: { context: { status, json: async () => ({ ok: false, reason }) } },
    });
    const interval = (
      queryClient: ReturnType<typeof renderHookWithProviders>["queryClient"],
      data: unknown,
      status: "pending" | "error" | "success" = data === undefined ? "pending" : "success",
    ) => {
      const query = queryClient.getQueryCache().getAll()[0];
      const fn = query.observers[0].options.refetchInterval as (q: {
        state: { data: unknown; status: string };
      }) => number | false;
      return fn({ state: { data: data === undefined ? undefined : { result: data, midpointMs: 0 }, status } });
    };

    it("stays disabled without a token and uses the public key", () => {
      const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot(null));
      expect(result.current.fetchStatus).toBe("idle");
      const { queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "public", "tok"]);
    });

    it("polls every 30 s while ok or rate limited and stops once refused for good", async () => {
      useFakeFns({ data: { ok: true, snapshot: snap }, error: null });
      const { result, queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(PUBLIC_SNAPSHOT_POLL_MS).toBe(30_000);
      expect(interval(queryClient, { ok: true, snapshot: snap })).toBe(30_000);
      expect(interval(queryClient, { ok: false, reason: "rate_limited" })).toBe(30_000);
      for (const reason of ["not_found", "revoked", "expired"]) {
        expect(interval(queryClient, { ok: false, reason })).toBe(false);
      }
    });

    it("polls while loading but stops when the first load fails with no data", async () => {
      useFakeFns({ data: { ok: true, snapshot: snap }, error: null });
      const { result, queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(interval(queryClient, undefined, "pending")).toBe(30_000);
      expect(interval(queryClient, undefined, "error")).toBe(false);
      // A failed refresh keeps the last good snapshot, so polling carries on.
      expect(interval(queryClient, { ok: true, snapshot: snap }, "error")).toBe(30_000);
    });

    it("reports a revoked link and does not poll", async () => {
      useFakeFns(refusal("revoked", 410));
      const { result, queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.data).toEqual({ ok: false, reason: "revoked" }));
      expect(interval(queryClient, result.current.data)).toBe(false);
    });

    it("keeps the last snapshot when a refresh is rate limited", async () => {
      const invoke = useFakeFns({ data: { ok: true, snapshot: snap }, error: null });
      const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.data).toEqual({ ok: true, snapshot: snap }));
      invoke.mockResolvedValue(refusal("rate_limited", 429));
      await act(async () => {
        await result.current.refetch();
      });
      expect(invoke).toHaveBeenCalledTimes(2);
      expect(result.current.data).toEqual({ ok: true, snapshot: snap });
    });

    it("shows rate_limited when there is no earlier snapshot", async () => {
      useFakeFns(refusal("rate_limited", 429));
      const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.data).toEqual({ ok: false, reason: "rate_limited" }));
      expect(result.current.reconnecting).toBe(false);
    });

    it("polls every 5 s while live or paused and every 30 s otherwise", async () => {
      useFakeFns({ data: { ok: true, snapshot: snap }, error: null });
      const { result, queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      for (const state of ["live", "paused"] as const) {
        expect(interval(queryClient, { ok: true, snapshot: sheet(state) })).toBe(5_000);
      }
      for (const state of ["idle", "ended"] as const) {
        expect(interval(queryClient, { ok: true, snapshot: sheet(state) })).toBe(30_000);
      }
      expect(interval(queryClient, { ok: true, snapshot: { ...sheet("live"), kind: "timer" } })).toBe(5_000);
    });

    it("waits Retry-After before the next poll when rate limited with no earlier snapshot", async () => {
      useFakeFns(rateLimited("60"));
      const { result, queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() =>
        expect(result.current.data).toEqual({ ok: false, reason: "rate_limited", retryAfterSeconds: 60 }),
      );
      expect(liveInterval(queryClient)).toBe(60_000);
    });

    it("keeps a live snapshot when rate limited, sets reconnecting and waits Retry-After, then clears it", async () => {
      const live = sheet("live");
      const invoke = useFakeFns({ data: { ok: true, snapshot: live }, error: null });
      const { result, queryClient } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.data).toEqual({ ok: true, snapshot: live }));
      expect(result.current.reconnecting).toBe(false);
      expect(liveInterval(queryClient)).toBe(5_000);

      invoke.mockResolvedValue(rateLimited("60"));
      await act(async () => {
        await result.current.refetch();
      });
      expect(invoke).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(result.current.reconnecting).toBe(true));
      expect(result.current.data).toEqual({ ok: true, snapshot: live });
      expect(liveInterval(queryClient)).toBe(60_000);

      invoke.mockResolvedValue({ data: { ok: true, snapshot: live }, error: null });
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.reconnecting).toBe(false));
      expect(liveInterval(queryClient)).toBe(5_000);
    });

    it("keeps the data and sets reconnecting on a network error after a good answer", async () => {
      const invoke = useFakeFns({ data: { ok: true, snapshot: snap }, error: null });
      const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      invoke.mockResolvedValue({ data: null, error: new Error("offline") });
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.reconnecting).toBe(true), { timeout: 4_000 });
      expect(result.current.data).toEqual({ ok: true, snapshot: snap });
      invoke.mockResolvedValue({ data: { ok: true, snapshot: snap }, error: null });
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.reconnecting).toBe(false));
    });

    it("measures the server clock offset from serverNow and the request midpoint", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.parse("2026-12-20T20:01:46.000Z"));
        useFakeFns({ data: { ok: true, snapshot: sheet("live", "2026-12-20T20:03:16.000Z") }, error: null });
        const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.offsetMs).toBe(90_000);
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps the offset at 0 for a v3 body with no server clock, whatever its updatedAt", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.parse("2026-12-20T20:01:46.000Z"));
        const v3 = { ...sheet("idle"), updatedAt: "2026-12-20T09:00:00.000Z" } as Record<string, unknown>;
        delete v3.live;
        delete v3.kind;
        useFakeFns({ data: { ok: true, snapshot: v3 }, error: null });
        const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data?.ok && result.current.data.snapshot.live.serverNow).toBeNull();
        expect(result.current.offsetMs).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it("gives a second observer of the same token the same offset, and a remount does not re-measure", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.parse("2026-12-20T20:01:46.000Z"));
        const invoke = useFakeFns({
          data: { ok: true, snapshot: sheet("live", "2026-12-20T20:03:16.000Z") },
          error: null,
        });
        const first = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
        await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
        expect(first.result.current.offsetMs).toBe(90_000);

        // Time moves on; a second observer and a remount read the cached body.
        vi.setSystemTime(Date.parse("2026-12-20T20:09:00.000Z"));
        const second = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"), {
          queryClient: first.queryClient,
        });
        expect(second.result.current.offsetMs).toBe(90_000);
        first.unmount();
        second.unmount();
        const remount = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"), {
          queryClient: first.queryClient,
        });
        expect(remount.result.current.offsetMs).toBe(90_000);
        // The mount refetch returns the same serverNow at a later midpoint: no re-measure.
        await waitFor(() => expect(invoke.mock.calls.length).toBeGreaterThanOrEqual(2));
        await act(async () => {
          await new Promise((r) => setTimeout(r, 50));
        });
        expect(remount.result.current.offsetMs).toBe(90_000);
      } finally {
        vi.useRealTimers();
      }
    });

    it("re-measures the offset from the second request's midpoint when serverNow changes", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.parse("2026-12-20T20:01:46.000Z"));
        const invoke = useFakeFns({ data: { ok: true, snapshot: sheet("live", "2026-12-20T20:03:16.000Z") }, error: null });
        const { result } = renderHookWithProviders(() => useRunOfShowPublicSnapshot("tok"));
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.offsetMs).toBe(90_000);
        // Same offset basis, but a new serverNow: only part of the body is equal.
        vi.setSystemTime(Date.parse("2026-12-20T20:02:00.000Z"));
        invoke.mockResolvedValue({ data: { ok: true, snapshot: sheet("live", "2026-12-20T20:02:30.000Z") }, error: null });
        await act(async () => {
          await result.current.refetch();
        });
        await waitFor(() => expect(result.current.offsetMs).toBe(30_000));
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe("useRunOfShowVersionState", () => {
  afterEach(() => vi.restoreAllMocks());

  const spyRpc = (data: unknown) => {
    const fake = createFakeSupabase({ "rpc:get_run_of_show_version_state": { data, error: null } });
    return vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
  };

  it("keeps a found state fresh forever", async () => {
    spyRpc({ snapshot: { columns: [], rows: [] }, artist_names: [] });
    const { result, queryClient } = renderHookWithProviders(() => useRunOfShowVersionState("v-1"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryCache().getAll()[0].isStale()).toBe(false);
  });

  it("treats a null answer as stale, so reopening the entry asks again", async () => {
    spyRpc(null);
    const { result, queryClient } = renderHookWithProviders(() => useRunOfShowVersionState("v-1"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(queryClient.getQueryCache().getAll()[0].isStale()).toBe(true);
  });
});

describe("template and segment hooks", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  const fakeRpc = (seed: Parameters<typeof createFakeSupabase>[0]) => {
    const fake = createFakeSupabase(seed);
    return vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
  };

  it("stays disabled without an id", () => {
    const rpc = vi.spyOn(supabase, "rpc");
    const from = vi.spyOn(supabase, "from");
    const statuses = [
      renderHookWithProviders(() => useRunOfShowTemplates(null)).result.current.fetchStatus,
      renderHookWithProviders(() => useRunOfShowTemplateDates(undefined)).result.current.fetchStatus,
      renderHookWithProviders(() => useRunOfShowSegments(null)).result.current.fetchStatus,
    ];
    expect(statuses).toEqual(["idle", "idle", "idle"]);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("loads templates and template dates under their run-of-show keys", async () => {
    const rpc = fakeRpc({
      "rpc:list_run_of_show_templates": { data: [], error: null },
      "rpc:run_of_show_template_dates": { data: [], error: null },
    });
    const t = renderHookWithProviders(() => useRunOfShowTemplates("org-1"));
    await waitFor(() => expect(t.result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith("list_run_of_show_templates", { p_org: "org-1" });
    expect(t.queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "templates", "org-1"]);

    const d = renderHookWithProviders(() => useRunOfShowTemplateDates("tpl-1"));
    await waitFor(() => expect(d.result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith("run_of_show_template_dates", { p_template: "tpl-1" });
    expect(d.queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "template-dates", "tpl-1"]);
  });

  it("loads segments for the org under the segments key", async () => {
    const fake = createFakeSupabase({ run_of_show_segments: { data: [], error: null } });
    vi.spyOn(supabase, "from").mockImplementation(((t: string) => fake.from(t)) as never);
    const { result, queryClient } = renderHookWithProviders(() => useRunOfShowSegments("org-1"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fake.calls).toContainEqual({ table: "run_of_show_segments", method: "eq", args: ["org_id", "org-1"] });
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "segments", "org-1"]);
  });

  it("every mutation busts the run-of-show prefix on success", async () => {
    const rpc = fakeRpc({
      "rpc:save_run_of_show_template": { data: "tpl-1", error: null },
      "rpc:copy_run_of_show_from_template": { data: "sheet-1", error: null },
      "rpc:save_run_of_show_segment": { data: "seg-1", error: null },
      "rpc:insert_run_of_show_segment": { data: 3, error: null },
    });
    const { result, queryClient } = renderHookWithProviders(() => ({
      saveTemplate: useSaveRunOfShowTemplate(),
      updateTemplate: useUpdateRunOfShowTemplate(),
      setDefault: useSetRunOfShowTemplateDefault(),
      deleteTemplate: useDeleteRunOfShowTemplate(),
      apply: useCopyRunOfShowFromTemplate(),
      saveSegment: useSaveRunOfShowSegment(),
      renameSegment: useRenameRunOfShowSegment(),
      deleteSegment: useDeleteRunOfShowSegment(),
      insertSegment: useInsertRunOfShowSegment(),
    }));
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      const r = result.current;
      expect(
        await r.saveTemplate.mutateAsync({ sheetId: "s1", name: "Gala", description: null, defaultForShow: false }),
      ).toBe("tpl-1");
      await r.updateTemplate.mutateAsync({ templateId: "tpl-1", name: "Gala 2", description: "x" });
      await r.setDefault.mutateAsync({ templateId: "tpl-1", showId: null });
      await r.deleteTemplate.mutateAsync({ templateId: "tpl-1" });
      expect(await r.apply.mutateAsync({ showDateId: "d1", templateId: "tpl-1", replace: false })).toBe("sheet-1");
      await r.saveSegment.mutateAsync({ sheetId: "s1", rowIds: ["r1"], name: "Encore" });
      await r.renameSegment.mutateAsync({ segmentId: "seg-1", name: "Finale" });
      await r.deleteSegment.mutateAsync({ segmentId: "seg-1" });
      expect(await r.insertSegment.mutateAsync({ sheetId: "s1", afterRowId: null, segmentId: "seg-1" })).toBe(3);
    });
    expect(inv).toHaveBeenCalledTimes(9);
    for (const call of inv.mock.calls) expect(call[0]).toEqual({ queryKey: ["run-of-show"] });
    expect(rpc).toHaveBeenCalledWith("insert_run_of_show_segment", {
      p_sheet: "s1", p_after_row: null, p_segment: "seg-1",
    });
  });

  it("toasts the translated name_taken message", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    fakeRpc({
      "rpc:save_run_of_show_template": {
        data: null,
        error: { message: "run_of_show_template_name_taken", code: "23505" } as unknown as Error,
      },
    });
    const { result } = renderHookWithProviders(() => useSaveRunOfShowTemplate());
    await act(async () => {
      result.current.mutate({ sheetId: "s1", name: "Gala", description: null, defaultForShow: false });
    });
    await waitFor(() => expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.templateNameTaken")));
  });

  it("applying a template does not toast copyNotEmpty and refreshes the prefix", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    fakeRpc({
      "rpc:copy_run_of_show_from_template": {
        data: null,
        error: { message: "run_of_show_copy_target_not_empty" } as unknown as Error,
      },
    });
    const { result, queryClient } = renderHookWithProviders(() => useCopyRunOfShowFromTemplate());
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      result.current.mutate({ showDateId: "d1", templateId: "tpl-1", replace: false });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(spy).not.toHaveBeenCalled();
    expect(inv).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
  });

  it("a deleted segment toasts segmentNotFound and refreshes the library", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    fakeRpc({
      "rpc:insert_run_of_show_segment": {
        data: null,
        error: { message: "run_of_show_segment_not_found", code: "P0002" } as unknown as Error,
      },
    });
    const { result, queryClient } = renderHookWithProviders(() => useInsertRunOfShowSegment());
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      result.current.mutate({ sheetId: "s1", afterRowId: "r1", segmentId: "seg-1" });
    });
    await waitFor(() => expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.segmentNotFound")));
    expect(inv).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
  });
});
