import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { act, screen, waitFor, within, fireEvent } from "@testing-library/react";
import i18n from "@/i18n";
import { STORAGE_KEY } from "@/i18n/config";
import { supabase } from "@/integrations/supabase/client";
import { renderWithProviders } from "@/test/renderWithProviders";
import { VOCABULARY } from "@/lib/orgKind";
import type { RunOfShowPublicLive, RunOfShowPublicSheet, RunOfShowPublicSnapshot, RunOfShowPublicTimer } from "@/data/runOfShow";
import { PUBLIC_LIVE_POLL_SECONDS } from "@/lib/runOfShow/publicView";
import RunOfShowSharePage from "./RunOfShowSharePage";
import vercel from "../../vercel.json";

const INJECTION = "<img src=x onerror=alert(1)>";
const MARKDOWN = "**bold** [link](https://example.com)";

const snapshot = (over: Partial<RunOfShowPublicSnapshot> = {}): RunOfShowPublicSnapshot => ({
  show: { program: "Winter Gala", subProgram: "Late show" },
  date: "2026-12-20",
  venue: "Hall One",
  sessions: [{ number: 1, start: "19:00:00" }],
  columns: [
    { key: "time", kind: "time", label: null, width: 80 },
    { key: "duration", kind: "duration", label: null, width: 96 },
    { key: "title", kind: "title", label: null, width: 288 },
    { key: "lights", kind: "cell", label: "Lights", width: 180 },
    { key: "sound", kind: "cell", label: "Sound", width: 200 },
  ],
  rows: [
    { position: 0, kind: "item", title: "Opening", durationSeconds: 600, cells: { lights: "Warm wash", sound: "Playback" }, timed: true },
    { position: 1, kind: "item", title: INJECTION, durationSeconds: 300, cells: { lights: MARKDOWN, sound: INJECTION }, timed: true },
  ],
  updatedAt: "2026-12-15T10:00:00Z",
  orgKind: "production",
  allowGerman: true,
  ...over,
});

const refusal = (reason: string, status: number) => ({
  data: null,
  error: { context: { status, json: async () => ({ ok: false, reason }) } },
});

function answer(value: unknown) {
  const invoke = vi.fn(async () => value);
  vi.spyOn(supabase, "functions", "get").mockReturnValue({ invoke } as never);
  return invoke;
}

function renderPage() {
  return renderWithProviders(
    <MemoryRouter initialEntries={["/run-of-show/share/tok"]}>
      <Routes>
        <Route path="/run-of-show/share/:token" element={<RunOfShowSharePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RunOfShowSharePage", () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage("en");
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    await i18n.changeLanguage("en");
  });

  it.each([
    ["not_found", 404, "This link does not exist.", "Check that you copied the whole link."],
    ["revoked", 410, "This link was switched off.", "Ask the person who sent it for a new one."],
    ["expired", 410, "This link has expired.", "Ask the person who sent it for a new one."],
  ])("explains a %s link and shows no table", async (reason, status, title, why) => {
    answer(refusal(reason, status));
    renderPage();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows the header and only the visible columns, with no artist column", async () => {
    const invoke = answer({ data: { ok: true, snapshot: snapshot() }, error: null });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Winter Gala · Late show" })).toBeInTheDocument();
    expect(screen.getByText(/Hall One/)).toBeInTheDocument();
    expect(screen.getByText("Opening")).toBeInTheDocument();
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Time", "Length", "Title", "Lights", "Sound"]);
    expect(invoke).toHaveBeenCalledWith(expect.stringContaining("run-of-show-view?token=tok"), { method: "GET" });
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText(/starting at/)).toBeInTheDocument();
  });

  it("share page renders v3 columns with localized default labels", async () => {
    answer({
      data: {
        ok: true,
        snapshot: snapshot({
          allowGerman: true,
          columns: [
            { key: "lights", kind: "cell", label: "Licht", width: 180 },
            { key: "title", kind: "title", label: "Nummer", width: 288 },
            { key: "time", kind: "time", label: null, width: 80 },
          ],
          rows: [
            { position: 0, kind: "section", title: "Erster Akt", durationSeconds: null, cells: {}, timed: true },
            { position: 1, kind: "item", title: "Opening", durationSeconds: 600, cells: { lights: "Warm wash" }, timed: true },
          ],
        }),
      },
      error: null,
    });
    localStorage.setItem(STORAGE_KEY, "de");
    await i18n.changeLanguage("de");
    renderPage();
    await screen.findByText("Opening");
    await waitFor(() =>
      expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Licht", "Nummer", "Zeit"]),
    );
    const [, section, item] = screen.getAllByRole("row");
    expect(within(section).getByRole("cell")).toHaveAttribute("colspan", "3");
    expect(within(item).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Warm wash", "Opening", "19:00"]);
  });

  it("share page renders a v2 snapshot", async () => {
    const v2 = snapshot({
      columns: [
        { key: "lights", label: "Lights", width: 180 },
        { key: "sound", label: "Sound", width: 200 },
      ] as unknown as RunOfShowPublicSnapshot["columns"],
    });
    answer({ data: { ok: true, snapshot: v2 }, error: null });
    renderPage();
    await screen.findByText("Opening");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Time",
      "Length",
      "Title",
      "Lights",
      "Sound",
    ]);
    expect(screen.getByText("Warm wash")).toBeInTheDocument();
  });

  it("stacks label and value pairs on a phone", async () => {
    const width = window.innerWidth;
    window.innerWidth = 375;
    try {
      answer({
        data: {
          ok: true,
          snapshot: snapshot({
            columns: [
              { key: "time", kind: "time", label: null, width: 80 },
              { key: "title", kind: "title", label: null, width: 288 },
              { key: "lights", kind: "cell", label: "Light", width: 180 },
              { key: "sound", kind: "cell", label: "Notes", width: 200 },
            ],
            rows: [
              { position: 0, kind: "section", title: "Act one", durationSeconds: null, cells: {}, timed: true },
              { position: 1, kind: "item", title: "Walk in", durationSeconds: 1800, cells: { lights: "House at 60" }, timed: false },
              { position: 2, kind: "item", title: "Opening", durationSeconds: 600, cells: { lights: "Cue 12", sound: "Haze" }, timed: true },
            ],
          }),
        },
        error: null,
      });
      renderPage();
      const opening = (await screen.findByText("Opening")).closest("li")!;
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(screen.getByText("Act one")).toBeInTheDocument();
      expect(within(opening).getByText("19:00")).toBeInTheDocument();
      expect(within(opening).getAllByRole("term").map((t) => t.textContent)).toEqual(["Light", "Notes"]);
      expect(within(opening).getAllByRole("definition").map((d) => d.textContent)).toEqual(["Cue 12", "Haze"]);
      const walk = screen.getByText("Walk in").closest("li")!;
      expect(within(walk).getByText("Not timed")).toBeInTheDocument();
    } finally {
      window.innerWidth = width;
    }
  });

  it("phone layout shows only the snapshot's columns as label and value pairs", async () => {
    const width = window.innerWidth;
    window.innerWidth = 375;
    try {
      // A link that narrowed the sheet to Title and Lights: the snapshot carries nothing else.
      answer({
        data: {
          ok: true,
          snapshot: snapshot({
            columns: [
              { key: "title", kind: "title", label: null, width: 288 },
              { key: "lights", kind: "cell", label: "Lights", width: 180 },
            ],
            rows: [
              { position: 0, kind: "item", title: "Opening", durationSeconds: 600, cells: { lights: "Cue 12" }, timed: true },
            ],
          }),
        },
        error: null,
      });
      renderPage();
      const opening = (await screen.findByText("Opening")).closest("li")!;
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(within(opening).getAllByRole("term").map((t) => t.textContent)).toEqual(["Lights"]);
      expect(within(opening).getAllByRole("definition").map((d) => d.textContent)).toEqual(["Cue 12"]);
      expect(screen.queryByText("Sound")).not.toBeInTheDocument();
      expect(screen.queryByText("Playback")).not.toBeInTheDocument();
    } finally {
      window.innerWidth = width;
    }
  });

  it.each([
    ["desktop", 1280],
    ["phone", 375],
  ])("no column count anywhere on the page (%s)", async (_layout, px) => {
    const width = window.innerWidth;
    window.innerWidth = px;
    try {
      answer({ data: { ok: true, snapshot: snapshot() }, error: null });
      const { container } = renderPage();
      await screen.findByText("Opening");
      expect(container.textContent).not.toMatch(/\d+\s+of\s+\d+/i);
      expect(container.textContent).not.toMatch(/columns?\b/i);
    } finally {
      window.innerWidth = width;
    }
  });

  it("switches the session start time with two sessions and nothing else", async () => {
    answer({
      data: {
        ok: true,
        snapshot: snapshot({
          sessions: [
            { number: 1, start: "19:00:00" },
            { number: 2, start: "21:30:00" },
          ],
        }),
      },
      error: null,
    });
    renderPage();
    await screen.findByText("Opening");
    // Every data row's cells after the Time column: Length, Title and each sheet column.
    const nonTimeCells = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((r) => within(r).getAllByRole("cell").slice(1).map((c) => c.textContent));
    const firstRow = () => screen.getAllByRole("row")[1];
    expect(within(firstRow()).getByText("19:00")).toBeInTheDocument();
    const caption = () => screen.getByText(/Times follow session/);
    expect(caption()).toHaveTextContent("Times follow session 1, starting at 19:00");
    const before = nonTimeCells();
    expect(before).toHaveLength(2);

    const tablist = screen.getByRole("tablist", { name: "Choose the session" });
    fireEvent.click(within(tablist).getByRole("tab", { name: "Session 2" }));

    expect(within(firstRow()).getByText("21:30")).toBeInTheDocument();
    expect(caption()).toHaveTextContent("Times follow session 2, starting at 21:30");
    expect(nonTimeCells()).toEqual(before);
    expect(screen.getAllByRole("columnheader")).toHaveLength(5);
  });

  it("marks a row left out of timing and leaves it out of the total", async () => {
    answer({
      data: {
        ok: true,
        snapshot: snapshot({
          rows: [
            { position: 0, kind: "item", title: "Walk in", durationSeconds: 1800, cells: {}, timed: false },
            { position: 1, kind: "item", title: "Opening", durationSeconds: 720, cells: {}, timed: true },
          ],
        }),
      },
      error: null,
    });
    renderPage();
    const table = await screen.findByRole("table");
    const [, walk, open] = within(table).getAllByRole("row");
    expect(within(walk).getByText("Not timed")).toBeInTheDocument();
    expect(within(walk).getByText("30:00").className).toMatch(/line-through/);
    expect(within(open).getByText("19:00")).toBeInTheDocument();
    expect(screen.getByText("12:00", { selector: "span:not(td span)" })).toBeInTheDocument();
    expect(screen.getByText(/row not timed/).textContent).toBe("1 row not timed");
  });

  it("a link with Time and Length hidden shows no total and no timing caption", async () => {
    answer({
      data: {
        ok: true,
        snapshot: snapshot({
          sessions: [],
          columns: [{ key: "title", kind: "title", label: null, width: 288 }],
          rows: [{ position: 0, kind: "item", title: "Opening", durationSeconds: null, cells: {}, timed: true }],
        }),
      },
      error: null,
    });
    renderPage();
    await screen.findByRole("table");
    expect(screen.queryByText(/^Total/)).not.toBeInTheDocument();
    expect(screen.queryByText("No session time is set, so times count from the start.")).not.toBeInTheDocument();
  });

  it("renders the show date as a tabular figure on its own line", async () => {
    answer({ data: { ok: true, snapshot: snapshot() }, error: null });
    renderPage();
    const date = await screen.findByText("Sun, 20/12/2026");
    expect(date).toHaveClass("tabular-nums");
  });

  it("renders an injected program name as literal heading text", async () => {
    answer({
      data: { ok: true, snapshot: snapshot({ show: { program: INJECTION, subProgram: null } }) },
      error: null,
    });
    renderPage();
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(INJECTION);
    expect(heading.querySelector("img")).toBeNull();
  });

  it("renders cells and titles as literal text, never as elements", async () => {
    answer({ data: { ok: true, snapshot: snapshot() }, error: null });
    const { container } = renderPage();
    await screen.findByText("Opening");
    expect(screen.getAllByText(INJECTION).length).toBeGreaterThan(0);
    expect(screen.getByText(MARKDOWN)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("strong")).toBeNull();
    expect(container.querySelector("table a")).toBeNull();
    expect(container.querySelector("table img, table strong")).toBeNull();
  });

  it("renders English even when German is stored and not allowed", async () => {
    localStorage.setItem(STORAGE_KEY, "de");
    await i18n.changeLanguage("de");
    answer({ data: { ok: true, snapshot: snapshot({ allowGerman: false }) }, error: null });
    renderPage();
    await screen.findByText("Opening");
    await waitFor(() => expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent("Time"));
    expect(localStorage.getItem(STORAGE_KEY)).toBe("de");
  });

  it("uses the org's vocabulary in the page copy and restores production on unmount", async () => {
    answer({ data: { ok: true, snapshot: snapshot({ orgKind: "staffing", rows: [] }) }, error: null });
    const { unmount } = renderPage();
    await screen.findByText("Nothing is planned for this date yet.");
    expect(i18n.options.interpolation?.defaultVariables).toBe(VOCABULARY.staffing.en);
    unmount();
    expect(i18n.options.interpolation?.defaultVariables).toBe(VOCABULARY.production.en);
  });

  it("shows a retry for a failed load and a calm line when rate limited up front", async () => {
    answer(refusal("rate_limited", 429));
    renderPage();
    const line = await screen.findByText(/Too many requests from your network/);
    expect(line).toHaveAttribute("role", "status");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("marks the loading skeleton busy", async () => {
    vi.spyOn(supabase, "functions", "get").mockReturnValue({ invoke: vi.fn(() => new Promise(() => {})) } as never);
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).not.toBeNull());
  });

  it("shows an error alert with retry when the request throws", async () => {
    answer({ data: null, error: { context: { status: 500, json: async () => ({}) } } });
    renderPage();
    expect(await screen.findByText("The running order could not be loaded.", undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("adds noindex and no-referrer meta while mounted and removes them after", async () => {
    answer(refusal("not_found", 404));
    const { unmount } = renderPage();
    await screen.findByText("This link does not exist.");
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    unmount();
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });

  it("serves the share route with noindex and no-referrer headers", () => {
    const rule = vercel.headers.find((h) => h.source === "/run-of-show/share/(.*)");
    const map = Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
    expect(map["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(map["Referrer-Policy"]).toBe("no-referrer");
  });

  describe("live follow view", () => {
    /** 19:12:16 in New York on the show day; the viewer is elsewhere. */
    const NOW = Date.parse("2026-12-21T00:12:16Z");
    const at = (msFromNow: number) => new Date(NOW + msFromNow).toISOString();

    const liveBlock = (over: Partial<RunOfShowPublicLive> = {}): RunOfShowPublicLive => ({
      state: "live",
      currentPosition: 1,
      currentStartedAt: at(-136_000),
      pausedAt: null,
      pausedSeconds: 0,
      showStartedAt: at(-736_000),
      plannedStartAt: "2026-12-21T00:00:00Z",
      // The projected end is 19:34:30 New York; planned 80 s earlier: 1:20 behind.
      plannedEndAt: at(1_334_000 - 80_000),
      endedAt: null,
      serverNow: new Date(NOW).toISOString(),
      ...over,
    });

    const liveSnapshot = (over: Partial<RunOfShowPublicSheet> = {}): RunOfShowPublicSheet => ({
      ...snapshot({
        sessions: [{ number: 1, start: "19:00:00" }],
        columns: [
          { key: "time", kind: "time", label: null, width: 80 },
          { key: "duration", kind: "duration", label: null, width: 96 },
          { key: "title", kind: "title", label: null, width: 288 },
        ],
        rows: [
          { position: 0, kind: "item", title: "Opening", durationSeconds: 600, cells: {}, timed: true },
          { position: 1, kind: "item", title: "Aerial duet", durationSeconds: 270, cells: {}, timed: true },
          { position: 2, kind: "item", title: "Finale", durationSeconds: 1200, cells: {}, timed: true },
        ],
      }),
      kind: "sheet",
      timeZone: "America/New_York",
      live: liveBlock(),
      ...over,
    });

    let width: number;
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(NOW);
      width = window.innerWidth;
      window.innerWidth = 375;
      Element.prototype.scrollIntoView = vi.fn();
    });
    afterEach(() => {
      vi.useRealTimers();
      window.innerWidth = width;
    });

    const current = () => document.querySelector('[data-live="current"]');

    it("shows Live, the pace and Ends about in the snapshot's zone, the filled current row and the footer", async () => {
      answer({ data: { ok: true, snapshot: liveSnapshot() }, error: null });
      renderPage();
      expect(await screen.findByText("Live")).toBeInTheDocument();
      expect(screen.getByText(/behind/)).toHaveTextContent("1:20 behind plan");
      expect(screen.getByText(/Ends about/)).toHaveTextContent("Ends about 19:34 New York time");
      expect(current()).toHaveTextContent("Aerial duet");
      expect(current()).toHaveTextContent(/2:1[34]/);
      expect(current()!.querySelector("[data-follow-fill]")).not.toBeNull();
      expect(document.querySelector('[data-live="done"]')).toHaveTextContent("Opening");
      expect(screen.getByRole("switch", { name: "Follow" })).toBeChecked();
      expect(screen.getByText(/^Updated/)).toBeInTheDocument();
    });

    it("polls every 5 seconds while live", async () => {
      const invoke = answer({ data: { ok: true, snapshot: liveSnapshot() }, error: null });
      renderPage();
      await screen.findByText("Live");
      expect(invoke).toHaveBeenCalledTimes(1);
      await act(() => vi.advanceTimersByTimeAsync(PUBLIC_LIVE_POLL_SECONDS * 1000));
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    });

    it("a link with Time and Length hidden shows the Live pill and the highlight only", async () => {
      answer({
        data: {
          ok: true,
          snapshot: liveSnapshot({
            sessions: [],
            columns: [{ key: "title", kind: "title", label: null, width: 288 }],
            rows: [
              { position: 0, kind: "item", title: "Opening", durationSeconds: null, cells: {}, timed: true },
              { position: 1, kind: "item", title: "Aerial duet", durationSeconds: null, cells: {}, timed: true },
            ],
            live: liveBlock({
              currentStartedAt: null,
              pausedAt: null,
              pausedSeconds: null,
              showStartedAt: null,
              plannedStartAt: null,
              plannedEndAt: null,
              endedAt: null,
            }),
          }),
        },
        error: null,
      });
      renderPage();
      expect(await screen.findByText("Live")).toBeInTheDocument();
      expect(current()).toHaveTextContent("Aerial duet");
      expect(screen.queryByText(/Ends about/)).not.toBeInTheDocument();
      expect(screen.queryByText(/behind|ahead|On time/)).not.toBeInTheDocument();
      expect(current()!.textContent).not.toMatch(/\d:\d\d/);
    });

    it("with no current position: the Live pill, no highlight and no countdown", async () => {
      answer({ data: { ok: true, snapshot: liveSnapshot({ live: liveBlock({ currentPosition: null }) }) }, error: null });
      renderPage();
      expect(await screen.findByText("Live")).toBeInTheDocument();
      expect(current()).toBeNull();
      expect(screen.queryByText(/Ends about/)).not.toBeInTheDocument();
    });

    it("rate limited after a good answer: the last state stays, keeps counting down, and says Reconnecting", async () => {
      let limited = false;
      const invoke = vi.fn(async () =>
        limited
          ? {
              data: null,
              error: { context: { status: 429, headers: { "Retry-After": "60" }, json: async () => ({ ok: false, reason: "rate_limited" }) } },
            }
          : { data: { ok: true, snapshot: liveSnapshot() }, error: null },
      );
      vi.spyOn(supabase, "functions", "get").mockReturnValue({ invoke } as never);
      renderPage();
      await screen.findByText("Live");
      limited = true;
      await act(() => vi.advanceTimersByTimeAsync(PUBLIC_LIVE_POLL_SECONDS * 1000));
      expect(await screen.findByText("Reconnecting")).toBeInTheDocument();
      expect(screen.queryByText(/^Updated/)).not.toBeInTheDocument();
      expect(screen.getByText("Live")).toBeInTheDocument();
      expect(current()).toHaveTextContent(/2:0[89]/);
    });

    it("an idle sheet link shows today's page with no follow controls", async () => {
      answer({ data: { ok: true, snapshot: liveSnapshot({ live: liveBlock({ state: "idle", currentPosition: null, currentStartedAt: null }) }) }, error: null });
      renderPage();
      await screen.findByText("Opening");
      expect(screen.queryByText("Live")).not.toBeInTheDocument();
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });
  });

  describe("timer link", () => {
    /** 19:12:16 in New York on the show day. */
    const NOW = Date.parse("2026-12-21T00:12:16Z");
    const at = (msFromNow: number) => new Date(NOW + msFromNow).toISOString();

    const live = (over: Partial<RunOfShowPublicLive> = {}): RunOfShowPublicLive => ({
      state: "live",
      currentPosition: 1,
      currentStartedAt: at(-136_000),
      pausedAt: null,
      pausedSeconds: 0,
      showStartedAt: at(-736_000),
      plannedStartAt: "2026-12-21T00:00:00Z",
      plannedEndAt: at(1_334_000 - 80_000),
      endedAt: null,
      serverNow: new Date(NOW).toISOString(),
      ...over,
    });

    const timerSnapshot = (over: Partial<RunOfShowPublicTimer> = {}): RunOfShowPublicTimer => ({
      kind: "timer",
      show: { program: "Moonlight Revue", subProgram: null },
      date: "2026-12-20",
      timeZone: "America/New_York",
      sessions: [{ number: 1, start: "19:00:00" }],
      plannedMinutes: null,
      rows: [
        { position: 0, title: "Opening", durationSeconds: 600 },
        { position: 1, title: "Aerial duet", durationSeconds: 270 },
        { position: 3, title: "Act one main block", durationSeconds: 2700 },
      ],
      live: live(),
      updatedAt: "2026-12-20T10:00:00Z",
      orgKind: "production",
      allowGerman: true,
      ...over,
    });

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(NOW);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const timer = () => screen.findByRole("timer", { name: "Speaker timer" });

    it("renders the speaker timer full screen: no top bar, no table, no sheet header", async () => {
      answer({ data: { ok: true, snapshot: timerSnapshot() }, error: null });
      renderPage();
      const root = await timer();
      expect(root).toHaveTextContent("Moonlight Revue");
      expect(root).toHaveTextContent("Aerial duet");
      expect(root.querySelector(".text-timer")).toHaveTextContent(/2:1[34]/);
      expect(root).toHaveTextContent("Next: Act one main block");
      // The venue clock reads the date's zone.
      expect(root).toHaveTextContent(/19:12:1\d/);
      expect(screen.queryByText("Showflow")).not.toBeInTheDocument();
      expect(document.querySelector("svg")).toBeNull();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    });

    it("polls every 5 seconds while live", async () => {
      const invoke = answer({ data: { ok: true, snapshot: timerSnapshot() }, error: null });
      renderPage();
      await timer();
      expect(invoke).toHaveBeenCalledTimes(1);
      await act(() => vi.advanceTimersByTimeAsync(PUBLIC_LIVE_POLL_SECONDS * 1000));
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    });

    it("keeps noindex and no-referrer on a timer link", async () => {
      answer({ data: { ok: true, snapshot: timerSnapshot() }, error: null });
      renderPage();
      await timer();
      expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
      expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    });

    it("empty titles (Title hidden on the sheet) show no title and no Next", async () => {
      answer({
        data: { ok: true, snapshot: timerSnapshot({ rows: timerSnapshot().rows.map((r) => ({ ...r, title: "" })) }) },
        error: null,
      });
      renderPage();
      const root = await timer();
      expect(root).not.toHaveTextContent("Aerial duet");
      expect(root).not.toHaveTextContent("Next:");
      expect(root.querySelector(".text-timer")).toHaveTextContent(/2:1[34]/);
    });

    it("before the show it counts down to the first session start", async () => {
      answer({
        data: {
          ok: true,
          snapshot: timerSnapshot({
            date: "2026-12-20",
            sessions: [{ number: 1, start: "19:30:00" }],
            live: live({ state: "idle", currentPosition: null, currentStartedAt: null, plannedStartAt: null, showStartedAt: null, plannedEndAt: null }),
          }),
        },
        error: null,
      });
      renderPage();
      const root = await timer();
      expect(root).toHaveTextContent("Starts at 19:30");
      expect(root).toHaveTextContent("Opening");
      expect(root.querySelector(".text-timer")).toHaveTextContent(/17:4[34]/);
    });

    it("after End show it says Ended with the end time in the venue zone (item C)", async () => {
      answer({
        data: {
          ok: true,
          snapshot: timerSnapshot({
            live: live({ state: "ended", currentPosition: null, currentStartedAt: null, endedAt: "2026-12-21T00:05:00Z" }),
          }),
        },
        error: null,
      });
      renderPage();
      const root = await timer();
      expect(root).toHaveTextContent("Ended");
      expect(root.querySelector(".text-timer")).toHaveTextContent(/^19:05$/);
    });

    it("rate limited after a good answer says Reconnecting and keeps counting (item A)", async () => {
      let limited = false;
      const invoke = vi.fn(async () =>
        limited
          ? {
              data: null,
              error: { context: { status: 429, headers: { "Retry-After": "60" }, json: async () => ({ ok: false, reason: "rate_limited" }) } },
            }
          : { data: { ok: true, snapshot: timerSnapshot() }, error: null },
      );
      vi.spyOn(supabase, "functions", "get").mockReturnValue({ invoke } as never);
      renderPage();
      await timer();
      limited = true;
      await act(() => vi.advanceTimersByTimeAsync(PUBLIC_LIVE_POLL_SECONDS * 1000));
      const root = await timer();
      expect(await within(root).findByText("Reconnecting")).toBeInTheDocument();
      expect(root.querySelector(".text-timer")).toHaveTextContent(/2:0[89]/);
    });
  });
});
