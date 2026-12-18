import { assertEquals } from "../_shared/test-asserts.ts";
import {
  buildPublicLive,
  buildPublicSnapshot,
  buildTimerSnapshot,
  clientIp,
  etagFor,
  ifNoneMatchHits,
  MAX_PUBLIC_COLUMNS,
  type RunOfShowPublicSnapshot,
  SNAPSHOT_VERSION,
  type EtagParts,
  type PublicLive,
  type SheetSnapshotInput,
  type SnapshotInput,
  throttleBucket,
} from "./snapshot.ts";
import { effectiveOrder } from "./columnOrder.ts";
import type { LiveDbRow } from "./liveRow.ts";

/** The idle live block every sheet snapshot test below passes through unchanged. */
const IDLE_LIVE: PublicLive = {
  state: "idle", currentPosition: null, currentStartedAt: null, pausedAt: null, pausedSeconds: null,
  showStartedAt: null, plannedStartAt: null, plannedEndAt: null, endedAt: null, serverNow: "2026-06-01T12:00:00.000Z",
};

const cellColumns = (snap: RunOfShowPublicSnapshot) => snap.columns.filter((c) => c.kind === "cell");

function input(overrides: Partial<SheetSnapshotInput> = {}): SheetSnapshotInput {
  return {
    timeZone: "Europe/Vienna",
    live: IDLE_LIVE,
    sheet: {
      updated_at: "2026-06-01T10:00:00+00:00",
      columns: [
        { key: "cue", label: "Cue", width: 120, visible: true },
        { key: "secret", label: "Notes for crew", width: 200, visible: false },
        { key: "light", label: "Light", width: 140, visible: true },
      ],
    },
    showDate: { date: "2026-06-20", venue: "Main hall", session_1: "19:30:00", session_2: null, session_3: "22:00:00" },
    show: { program: "Gala", sub_program: "Summer" },
    rows: [
      { position: 0, kind: "section", title: "Act one", duration_seconds: null, cells: {} },
      {
        position: 1,
        kind: "item",
        title: "Opening",
        duration_seconds: 300,
        cells: { cue: "Q1", secret: "hidden text", light: 7, unknown: "x" },
      },
      { position: 2, kind: "note", title: "Doors close", duration_seconds: null, cells: { light: "blue" } },
    ],
    orgKind: "production",
    allowGerman: false,
    // The link chose everything the fixtures use; the A2 tests below narrow it.
    linkColumns: ["time", "duration", "title", "cue", "secret", "light", ...Array.from({ length: 15 }, (_, i) => `c${i}`)],
    ...overrides,
  };
}

Deno.test("buildPublicSnapshot keeps visible columns in order and only their string cells", () => {
  const snap = buildPublicSnapshot(input());
  assertEquals(snap, {
    kind: "sheet",
    show: { program: "Gala", subProgram: "Summer" },
    date: "2026-06-20",
    timeZone: "Europe/Vienna",
    venue: "Main hall",
    sessions: [{ number: 1, start: "19:30:00" }, { number: 3, start: "22:00:00" }],
    columns: [
      { key: "time", kind: "time", label: null, width: 80 },
      { key: "duration", kind: "duration", label: null, width: 96 },
      { key: "title", kind: "title", label: null, width: 288 },
      { key: "cue", kind: "cell", label: "Cue", width: 120 },
      { key: "light", kind: "cell", label: "Light", width: 140 },
    ],
    rows: [
      { position: 0, kind: "section", title: "Act one", durationSeconds: null, timed: true, cells: {} },
      { position: 1, kind: "item", title: "Opening", durationSeconds: 300, timed: true, cells: { cue: "Q1" } },
      { position: 2, kind: "note", title: "Doors close", durationSeconds: null, timed: true, cells: { light: "blue" } },
    ],
    live: IDLE_LIVE,
    updatedAt: "2026-06-01T10:00:00+00:00",
    orgKind: "production",
    allowGerman: false,
    dateFormat: { dateOrder: "dmy", clock: "h23" },
  });
});

Deno.test("buildPublicSnapshot drops malformed columns, unknown row kinds and non-object cells", () => {
  const snap = buildPublicSnapshot(input({
    sheet: {
      updated_at: "u",
      columns: [
        { key: "cue", label: "Cue", width: 120, visible: true },
        { key: 5, label: "Bad", width: 1, visible: true },
        "garbage",
        { key: "nolabel", width: 1, visible: true },
      ],
    },
    rows: [
      { position: 0, kind: "weird", title: "x", duration_seconds: null, cells: {} },
      { position: 1, kind: "item", title: "ok", duration_seconds: 60, cells: ["Q1"] },
    ],
  }));
  assertEquals(cellColumns(snap), [{ key: "cue", kind: "cell", label: "Cue", width: 120 }]);
  assertEquals(snap.rows, [{ position: 1, kind: "item", title: "ok", durationSeconds: 60, timed: true, cells: {} }]);
});

Deno.test("buildPublicSnapshot caps visible columns", () => {
  const columns = Array.from({ length: MAX_PUBLIC_COLUMNS + 3 }, (_, i) => ({
    key: `c${i}`, label: `C${i}`, width: 100, visible: true,
  }));
  const snap = buildPublicSnapshot(input({ sheet: { updated_at: "u", columns } }));
  assertEquals(cellColumns(snap).length, MAX_PUBLIC_COLUMNS);
  assertEquals(cellColumns(snap)[MAX_PUBLIC_COLUMNS - 1].key, `c${MAX_PUBLIC_COLUMNS - 1}`);
});

Deno.test("buildPublicSnapshot handles a sheet whose columns are not an array", () => {
  const snap = buildPublicSnapshot(input({ sheet: { updated_at: "u", columns: { cue: true } } }));
  assertEquals(cellColumns(snap), []);
  assertEquals(snap.rows[1].cells, {});
});

const keysOf = (snap: RunOfShowPublicSnapshot) => snap.columns.map((c) => c.key);

Deno.test("built-ins in column_order order with null labels", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, column_order: ["light", "title", "cue", "duration", "time", "artists", "secret"] },
  }));
  assertEquals(snap.columns, [
    { key: "light", kind: "cell", label: "Light", width: 140 },
    { key: "title", kind: "title", label: null, width: 288 },
    { key: "cue", kind: "cell", label: "Cue", width: 120 },
    { key: "duration", kind: "duration", label: null, width: 96 },
    { key: "time", kind: "time", label: null, width: 80 },
  ]);
});

Deno.test("renamed built-in carries its label", () => {
  const snap = buildPublicSnapshot(input({
    sheet: {
      ...input().sheet,
      builtin_columns: { title: { label: "Cue name", width: 320 }, time: { label: "   " }, duration: { width: 9999 } },
    },
  }));
  assertEquals(snap.columns.slice(0, 3), [
    { key: "time", kind: "time", label: null, width: 80 },
    { key: "duration", kind: "duration", label: null, width: 480 },
    { key: "title", kind: "title", label: "Cue name", width: 320 },
  ]);
});

Deno.test("hidden built-in and hidden cell absent", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { duration: { visible: false }, time: { visible: true } } },
  }));
  assertEquals(keysOf(snap), ["time", "title", "cue", "light"]);
  for (const r of snap.rows) assertEquals("secret" in r.cells, false);
});

Deno.test("artists never sent even when visible", () => {
  const snap = buildPublicSnapshot(input({
    sheet: {
      ...input().sheet,
      builtin_columns: { artists: { visible: true, label: "Who" } },
      column_order: ["artists", "time", "duration", "title"],
    },
  }));
  assertEquals(keysOf(snap).includes("artists"), false);
  assertEquals(snap.columns.some((c) => (c.kind as string) === "artists"), false);
  assertEquals(keysOf(snap), ["time", "duration", "title", "cue", "light"]);
});

Deno.test("title hidden blanks item titles but not section and note titles", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { title: { visible: false } } },
  }));
  assertEquals(keysOf(snap), ["time", "duration", "cue", "light"]);
  assertEquals(snap.rows.map((r) => r.title), ["Act one", "", "Doors close"]);
  // Durations still go out: timing uses them.
  assertEquals(snap.rows[1].durationSeconds, 300);
});

Deno.test("length hidden, time shown: durations still go out, since start times are built from them", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { duration: { visible: false } } },
  }));
  assertEquals(keysOf(snap), ["time", "title", "cue", "light"]);
  assertEquals(snap.rows[1].durationSeconds, 300);
  assertEquals(snap.sessions.map((x) => x.number), [1, 3]);
});

Deno.test("time hidden, length shown: durations go out, session starts do not", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { time: { visible: false } } },
  }));
  assertEquals(keysOf(snap), ["duration", "title", "cue", "light"]);
  assertEquals(snap.rows[1].durationSeconds, 300);
  assertEquals(snap.sessions, []);
});

Deno.test("time and length both hidden: no durations and no session starts leave the server", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { time: { visible: false }, duration: { visible: false } } },
  }));
  assertEquals(keysOf(snap), ["title", "cue", "light"]);
  assertEquals(snap.rows.map((r) => r.durationSeconds), [null, null, null]);
  assertEquals(snap.sessions, []);
  assertEquals(JSON.stringify(snap).includes("19:30"), false);
});

Deno.test("unknown and missing keys in column_order fall back to the default order", () => {
  const bad = buildPublicSnapshot(input({ sheet: { ...input().sheet, column_order: "nope" } }));
  assertEquals(keysOf(bad), ["time", "duration", "title", "cue", "light"]);
  const empty = buildPublicSnapshot(input({ sheet: { ...input().sheet, column_order: [] } }));
  assertEquals(keysOf(empty), ["time", "duration", "title", "cue", "light"]);
  // "ghost" is unknown, "title" repeats, time and duration and every cell are missing.
  const partial = buildPublicSnapshot(input({
    sheet: { ...input().sheet, column_order: ["ghost", "title", 7, "title"] },
  }));
  assertEquals(keysOf(partial), ["time", "duration", "title", "cue", "light"]);
  // A missing built-in goes in front of its nearest placed successor in the default order.
  const moved = buildPublicSnapshot(input({
    sheet: { ...input().sheet, column_order: ["light", "title", "time"] },
  }));
  assertEquals(keysOf(moved), ["light", "duration", "title", "time", "cue"]);
});

Deno.test("effectiveOrder: default order, unknown dropped, duplicates once, departments appended", () => {
  assertEquals(effectiveOrder(undefined, ["a", "b"]), ["time", "duration", "title", "artists", "a", "b"]);
  assertEquals(effectiveOrder(["b", "x", "b"], ["a", "b"]), ["time", "duration", "title", "artists", "b", "a"]);
  // Artists' default successors are the department keys, so it lands in front of Notes.
  assertEquals(effectiveOrder(["notes", "title"], ["notes", "fresh"]), ["artists", "notes", "time", "duration", "title", "fresh"]);
  assertEquals(effectiveOrder(["artists", "title"], []), ["artists", "time", "duration", "title"]);
  assertEquals(effectiveOrder(["title", "duration"], []), ["title", "time", "duration", "artists"]);
});

Deno.test("12 cell cap still applies with built-ins present", () => {
  const columns = Array.from({ length: MAX_PUBLIC_COLUMNS + 3 }, (_, i) => ({
    key: `c${i}`, label: `C${i}`, width: 100, visible: true,
  }));
  const snap = buildPublicSnapshot(input({ sheet: { updated_at: "u", columns, column_order: ["c0", "title"] } }));
  assertEquals(cellColumns(snap).length, MAX_PUBLIC_COLUMNS);
  assertEquals(snap.columns.length, MAX_PUBLIC_COLUMNS + 3);
  assertEquals(keysOf(snap).slice(0, 4), ["c0", "time", "duration", "title"]);
  assertEquals(keysOf(snap).at(-1), `c${MAX_PUBLIC_COLUMNS - 1}`);
});

// Tokens are stored hashed (A2: only a SHA-256 of each token is kept), but the link
// is still a bearer credential. Adding any key here, a download, or artist names to
// the public view requires a privacy policy and Trust Center change. Do not update
// this list without that. `timed` (snapshot version 2) is the exception the run of
// show timing plan made: it only says whether a row already shown counts toward the
// total, and adds nothing about people. `kind` on columns (version 3, the built-in
// columns plan) says which built-in a column is; a built-in `label` is the sheet's own
// column name. Neither adds anything about people, and Artists never goes out. The
// link's name and its column list are never sent; the list only narrows `columns`.
Deno.test("payload guard: the snapshot carries exactly the allowed keys at every level", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { title: { label: "Cue name" }, artists: { visible: true } } },
  }));
  const keys = (o: object) => Object.keys(o).sort();
  assertEquals(keys(snap), [
    "allowGerman", "columns", "date", "dateFormat", "kind", "live", "orgKind", "rows", "sessions", "show", "timeZone",
    "updatedAt", "venue",
  ]);
  assertEquals(keys(snap.live), PUBLIC_LIVE_KEYS);
  assertEquals(keys(snap.show), ["program", "subProgram"]);
  for (const c of snap.columns) assertEquals(keys(c), ["key", "kind", "label", "width"]);
  assertEquals(snap.columns.map((c) => c.kind).sort(), ["cell", "cell", "duration", "time", "title"]);
  for (const r of snap.rows) assertEquals(keys(r), ["cells", "durationSeconds", "kind", "position", "timed", "title"]);
  for (const s of snap.sessions) assertEquals(keys(s), ["number", "start"]);
  const visible = new Set(snap.columns.map((c) => c.key));
  for (const r of snap.rows) {
    for (const [k, v] of Object.entries(r.cells)) {
      assertEquals(visible.has(k), true);
      assertEquals(typeof v, "string");
    }
  }
});

Deno.test("buildPublicSnapshot: timed is false only for an item whose timed is exactly false", () => {
  const snap = buildPublicSnapshot(input({
    rows: [
      { position: 0, kind: "item", title: "Left out", duration_seconds: 120, timed: false, cells: {} },
      { position: 1, kind: "item", title: "Counted", duration_seconds: 60, timed: true, cells: {} },
      { position: 2, kind: "item", title: "No flag", duration_seconds: 30, cells: {} },
      { position: 3, kind: "item", title: "Null flag", duration_seconds: 30, timed: null, cells: {} },
      { position: 4, kind: "section", title: "Section", duration_seconds: null, timed: false, cells: {} },
      { position: 5, kind: "note", title: "Note", duration_seconds: null, timed: false, cells: {} },
    ],
  }));
  assertEquals(snap.rows.map((r) => r.timed), [false, true, true, true, true, true]);
  // Left out of timing keeps its length: the client decides what the total counts.
  assertEquals(snap.rows[0].durationSeconds, 120);
});

Deno.test("SNAPSHOT_VERSION is 4 since snapshots carry kind, zone and the live block", () => {
  assertEquals(SNAPSHOT_VERSION, "4");
});

const BASE_PARTS: EtagParts = {
  sheetUpdatedAt: "2026-06-01T10:00:00+00:00",
  showDateUpdatedAt: "2026-05-01T10:00:00+00:00",
  showUpdatedAt: "2026-04-01T10:00:00+00:00",
  orgKind: "production",
  allowGerman: false,
  linkColumns: ["title", "cue"],
  kind: "sheet",
  timeZone: "Europe/Berlin",
  liveState: "none",
  liveUpdatedAt: null,
};

Deno.test("etagFor is a stable weak ETag", async () => {
  const a = await etagFor(BASE_PARTS);
  const b = await etagFor({ ...BASE_PARTS });
  assertEquals(a, b);
  assertEquals(/^W\/"[0-9a-f]{32}"$/.test(a), true);
});

Deno.test("etag changes with SNAPSHOT_VERSION", async () => {
  assertEquals(await etagFor(BASE_PARTS), await etagFor(BASE_PARTS, SNAPSHOT_VERSION));
  assertEquals((await etagFor(BASE_PARTS)) === (await etagFor(BASE_PARTS, "2")), false);
});

Deno.test("etagFor changes when any one input changes", async () => {
  const base = await etagFor(BASE_PARTS);
  const variants: EtagParts[] = [
    { ...BASE_PARTS, sheetUpdatedAt: "2026-06-01T10:00:01+00:00" },
    { ...BASE_PARTS, showDateUpdatedAt: "2026-05-01T10:00:01+00:00" },
    { ...BASE_PARTS, showUpdatedAt: "2026-04-01T10:00:01+00:00" },
    { ...BASE_PARTS, orgKind: "staffing" },
    { ...BASE_PARTS, allowGerman: true },
    { ...BASE_PARTS, linkColumns: ["title", "cue", "light"] },
    { ...BASE_PARTS, kind: "timer" },
    { ...BASE_PARTS, timeZone: "Europe/Vienna" },
    { ...BASE_PARTS, liveState: "idle" },
    { ...BASE_PARTS, liveState: "live" },
    { ...BASE_PARTS, liveUpdatedAt: "2026-06-01T11:59:00+00:00" },
    { ...BASE_PARTS, dateFormat: { dateOrder: "mdy", clock: "h12" } },
  ];
  for (const v of variants) assertEquals((await etagFor(v)) === base, false);
});

Deno.test("ifNoneMatchHits handles weak, strong, lists, star and garbage", () => {
  const etag = 'W/"abc123"';
  assertEquals(ifNoneMatchHits(null, etag), false);
  assertEquals(ifNoneMatchHits("", etag), false);
  assertEquals(ifNoneMatchHits('W/"abc123"', etag), true);
  assertEquals(ifNoneMatchHits('"abc123"', etag), true);
  assertEquals(ifNoneMatchHits('"zzz", W/"abc123"', etag), true);
  assertEquals(ifNoneMatchHits(' "zzz" ,"abc123" ', etag), true);
  assertEquals(ifNoneMatchHits("*", etag), true);
  assertEquals(ifNoneMatchHits('"abc1234"', etag), false);
  assertEquals(ifNoneMatchHits("abc123", etag), false);
  assertEquals(ifNoneMatchHits("garbage,,;", etag), false);
});

Deno.test("clientIp prefers cf-connecting-ip over x-real-ip and x-forwarded-for", () => {
  const h = new Headers({ "cf-connecting-ip": "198.51.100.7", "x-real-ip": "192.0.2.1", "x-forwarded-for": "203.0.113.9" });
  assertEquals(clientIp(h), "198.51.100.7");
});

Deno.test("clientIp falls back to x-real-ip, then the leftmost x-forwarded-for entry", () => {
  assertEquals(clientIp(new Headers({ "x-real-ip": " 192.0.2.1 ", "x-forwarded-for": "203.0.113.9" })), "192.0.2.1");
  assertEquals(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" })), "203.0.113.9");
});

Deno.test("clientIp is unknown when no header carries an address", () => {
  assertEquals(clientIp(new Headers({ "x-forwarded-for": "  " })), "unknown");
  assertEquals(clientIp(new Headers()), "unknown");
});

Deno.test("clientIp buckets IPv6 by /64", () => {
  assertEquals(clientIp(new Headers({ "cf-connecting-ip": "2001:db8:1:2:aaaa:bbbb:cccc:dddd" })), "2001:db8:1:2::/64");
  assertEquals(
    clientIp(new Headers({ "cf-connecting-ip": "2001:db8:1:2::1" })),
    clientIp(new Headers({ "cf-connecting-ip": "2001:0db8:0001:0002:ffff::9" })),
  );
  assertEquals(clientIp(new Headers({ "x-forwarded-for": "2001:db8::1" })), "2001:db8:0:0::/64");
  assertEquals(clientIp(new Headers({ "x-forwarded-for": "::1" })), "0:0:0:0::/64");
  assertEquals(clientIp(new Headers({ "cf-connecting-ip": "2001:db8:1:3::1" })) === "2001:db8:1:2::/64", false);
});

Deno.test("throttleBucket is a keyed hash that never contains the IP", async () => {
  const a = await throttleBucket("203.0.113.9", "service-key");
  assertEquals(/^ros-view:[0-9a-f]{64}$/.test(a), true);
  assertEquals(a.includes("203.0.113.9"), false);
  assertEquals(await throttleBucket("203.0.113.9", "service-key"), a);
  assertEquals((await throttleBucket("203.0.113.10", "service-key")) === a, false);
  assertEquals((await throttleBucket("203.0.113.9", "other-key")) === a, false);
});

// --- per-link columns (A2) ---

Deno.test("link narrows columns: visible and chosen only", () => {
  const snap = buildPublicSnapshot(input({ linkColumns: ["title", "light", "duration"] }));
  assertEquals(keysOf(snap), ["duration", "title", "light"]);
});

Deno.test("title shown although missing from the link list", () => {
  const snap = buildPublicSnapshot(input({ linkColumns: ["cue"] }));
  assertEquals(keysOf(snap), ["title", "cue"]);
  assertEquals(snap.rows[1].title, "Opening");
  assertEquals(buildPublicSnapshot(input({ linkColumns: [] })).columns.map((c) => c.key), ["title"]);
});

Deno.test("column hidden on the sheet but chosen is absent, and present again when the sheet shows it", () => {
  const hidden = buildPublicSnapshot(input({ linkColumns: ["title", "secret"] }));
  assertEquals(keysOf(hidden), ["title"]);
  for (const r of hidden.rows) assertEquals("secret" in r.cells, false);
  const sheet = input().sheet;
  const shown = buildPublicSnapshot(input({
    sheet: { ...sheet, columns: (sheet.columns as Array<Record<string, unknown>>).map((c) => ({ ...c, visible: true })) },
    linkColumns: ["title", "secret"],
  }));
  assertEquals(keysOf(shown), ["title", "secret"]);
  assertEquals(shown.rows[1].cells, { secret: "hidden text" });
});

Deno.test("artists never, even if a link of old data lists it", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { artists: { visible: true } } },
    linkColumns: ["title", "artists", "cue"],
  }));
  assertEquals(keysOf(snap), ["title", "cue"]);
});

Deno.test("cells only for shown keys", () => {
  const snap = buildPublicSnapshot(input({ linkColumns: ["title", "cue"] }));
  const shown = new Set(keysOf(snap));
  for (const r of snap.rows) for (const k of Object.keys(r.cells)) assertEquals(shown.has(k), true);
  assertEquals(snap.rows[2].cells, {});
  assertEquals(snap.rows[1].cells, { cue: "Q1" });
});

Deno.test("title hidden on the sheet blanks item titles even when the link lists title", () => {
  const snap = buildPublicSnapshot(input({
    sheet: { ...input().sheet, builtin_columns: { title: { visible: false } } },
    linkColumns: ["title", "cue"],
  }));
  assertEquals(keysOf(snap), ["cue"]);
  assertEquals(snap.rows.map((r) => r.title), ["Act one", "", "Doors close"]);
  // The link lists neither Time nor Length, so no durations and no session starts go out.
  assertEquals(snap.rows[1].durationSeconds, null);
  assertEquals(snap.sessions, []);
});

Deno.test("12 cell cap applies after the link filter", () => {
  const columns = Array.from({ length: MAX_PUBLIC_COLUMNS + 3 }, (_, i) => ({
    key: `c${i}`, label: `C${i}`, width: 100, visible: true,
  }));
  // The link leaves out c0 to c2: c3 to c14 (12 columns) all fit.
  const chosen = ["title", ...columns.slice(3).map((c) => c.key)];
  const snap = buildPublicSnapshot(input({ sheet: { updated_at: "u", columns }, linkColumns: chosen }));
  assertEquals(cellColumns(snap).length, MAX_PUBLIC_COLUMNS);
  assertEquals(cellColumns(snap)[0].key, "c3");
  assertEquals(cellColumns(snap).at(-1)?.key, `c${MAX_PUBLIC_COLUMNS + 2}`);
});

Deno.test("etag changes when link columns change, not when their order does", async () => {
  const base = await etagFor({ ...BASE_PARTS, linkColumns: ["title", "cue", "light"] });
  assertEquals(await etagFor({ ...BASE_PARTS, linkColumns: ["light", "title", "cue"] }), base);
  assertEquals((await etagFor({ ...BASE_PARTS, linkColumns: ["title", "cue"] })) === base, false);
  assertEquals((await etagFor({ ...BASE_PARTS, linkColumns: ["title", "cue", "lights"] })) === base, false);
});

// --- live block and timer snapshot (B2 Task 4) ---

const PUBLIC_LIVE_KEYS = [
  "currentPosition", "currentStartedAt", "endedAt", "pausedAt", "pausedSeconds", "plannedEndAt", "plannedStartAt",
  "serverNow", "showStartedAt", "state",
];
/** The seven timing fields Decision 11 (ruling F3) nulls when Time and Length are both hidden. */
const TIMING_FIELDS = [
  "currentStartedAt", "pausedAt", "pausedSeconds", "plannedStartAt", "plannedEndAt", "showStartedAt", "endedAt",
] as const;

const NOW = Date.parse("2026-06-01T12:00:00Z");
// Distinctive ids and names: the guards below assert none of them ever leaves the server.
const ROW_ID = (n: number) => `row-id-secret-${n}`;
const SHEET_ID = "sheet-id-secret";
const USER_ID = "caller-user-id-secret";
const RUN_ID = "run-id-secret";
const CALLER_NAME = "Caller Name Secret";
const LOG_MARK = "live-log-secret";

const LIVE_ROWS: SnapshotInput["rows"] = [
  { id: ROW_ID(0), position: 0, kind: "section", title: "Act one", duration_seconds: null, cells: {} },
  { id: ROW_ID(1), position: 1, kind: "item", title: "Opening", duration_seconds: 300, timed: true, cells: { cue: "Q1" } },
  { id: ROW_ID(2), position: 2, kind: "item", title: "Left out", duration_seconds: 120, timed: false, cells: {} },
  { id: ROW_ID(3), position: 3, kind: "note", title: "Doors", duration_seconds: null, cells: {} },
  { id: ROW_ID(4), position: 4, kind: "item", title: "No length", duration_seconds: null, cells: {} },
  { id: ROW_ID(5), position: 5, kind: "item", title: "Speech", duration_seconds: 600, timed: true, cells: { cue: "Q2" } },
];

function liveDbRow(o: Partial<LiveDbRow> = {}): LiveDbRow {
  return {
    state: "live",
    current_row_id: ROW_ID(5),
    current_started_at: "2026-06-01T11:58:00Z",
    paused_at: null,
    paused_seconds: 0,
    show_started_at: "2026-06-01T11:30:00Z",
    planned_start_at: "2026-06-01T11:30:00Z",
    ended_at: null,
    last_activity_at: "2026-06-01T11:58:00Z",
    updated_at: "2026-06-01T11:58:00Z",
    ...o,
  };
}

/** A row as if the select had read every column: the forbidden ones must never leak. */
function leakyRow(o: Partial<LiveDbRow> = {}): LiveDbRow {
  return {
    ...liveDbRow(o),
    caller_user_id: USER_ID,
    caller_name: CALLER_NAME,
    run_id: RUN_ID,
    step_seq: 424242,
    keep_times: "keep-times-secret",
    sheet_id: SHEET_ID,
    id: "live-row-id-secret",
    log: [{ row_id: ROW_ID(1), started_at: LOG_MARK }],
  } as unknown as LiveDbRow;
}

const liveOf = (live: LiveDbRow | null, o: { plannedMinutes?: number | null; durationsShown?: boolean; rows?: SnapshotInput["rows"]; nowMs?: number } = {}) =>
  buildPublicLive({
    live,
    rows: o.rows ?? LIVE_ROWS,
    plannedMinutes: o.plannedMinutes === undefined ? null : o.plannedMinutes,
    durationsShown: o.durationsShown ?? true,
    nowMs: o.nowMs ?? NOW,
  });

function assertNoSecrets(value: unknown, label = "") {
  const json = JSON.stringify(value);
  for (const secret of [
    ...LIVE_ROWS.map((r) => r.id as string), SHEET_ID, USER_ID, RUN_ID, CALLER_NAME, LOG_MARK, "424242",
    "keep-times-secret", "live-row-id-secret",
  ]) {
    assertEquals(json.includes(secret), false, `${label} leaks ${secret}`);
  }
  for (const key of ["runId", "callerUserId", "callerName", "stepSeq", "keepTimes", "currentRowId", "rowId", "id"]) {
    assertEquals(json.includes(`"${key}"`), false, `${label} carries key ${key}`);
  }
}

Deno.test("buildPublicLive: a live run names its current row by position", () => {
  assertEquals(liveOf(liveDbRow(), { plannedMinutes: 135 }), {
    state: "live",
    currentPosition: 5,
    currentStartedAt: "2026-06-01T11:58:00Z",
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: "2026-06-01T11:30:00Z",
    plannedStartAt: "2026-06-01T11:30:00Z",
    plannedEndAt: "2026-06-01T13:45:00.000Z",
    endedAt: null,
    serverNow: "2026-06-01T12:00:00.000Z",
  });
});

Deno.test("buildPublicLive: a deleted current row, or one outside the rows read, gives a null position", () => {
  assertEquals(liveOf(liveDbRow({ current_row_id: "gone" })).currentPosition, null);
  assertEquals(liveOf(liveDbRow(), { rows: LIVE_ROWS.slice(0, 5) }).currentPosition, null);
  assertEquals(liveOf(liveDbRow({ current_row_id: null })).currentPosition, null);
  // Still live: the page shows the pill with no highlight.
  assertEquals(liveOf(liveDbRow({ current_row_id: "gone" })).state, "live");
});

Deno.test("buildPublicLive: planned end is the planned length, else the timed total", () => {
  assertEquals(liveOf(liveDbRow(), { plannedMinutes: 135 }).plannedEndAt, "2026-06-01T13:45:00.000Z");
  // Timed total: 300 + 0 (null length) + 600; the left-out item and the bands add nothing.
  assertEquals(liveOf(liveDbRow(), { plannedMinutes: null }).plannedEndAt, "2026-06-01T11:45:00.000Z");
  assertEquals(liveOf(liveDbRow({ planned_start_at: null })).plannedEndAt, null);
});

Deno.test("buildPublicLive: paused carries when it paused and the paused seconds", () => {
  const live = liveOf(liveDbRow({ state: "paused", paused_at: "2026-06-01T11:59:00Z", paused_seconds: 42 }));
  assertEquals(live.state, "paused");
  assertEquals(live.pausedAt, "2026-06-01T11:59:00Z");
  assertEquals(live.pausedSeconds, 42);
  assertEquals(live.currentPosition, 5);
});

Deno.test("buildPublicLive: Time and Length hidden null all seven timing fields, live and ended", () => {
  for (const row of [
    liveDbRow({ state: "paused", paused_at: "2026-06-01T11:59:00Z", paused_seconds: 42 }),
    liveDbRow(),
    liveDbRow({ state: "ended", ended_at: "2026-06-01T11:59:00Z", current_row_id: null }),
  ]) {
    const live = liveOf(row, { plannedMinutes: 135, durationsShown: false });
    for (const field of TIMING_FIELDS) assertEquals(live[field], null, `${row.state} ${field}`);
    // The pill and the highlight stay.
    assertEquals(live.state, row.state);
    assertEquals(live.serverNow, "2026-06-01T12:00:00.000Z");
  }
  assertEquals(liveOf(liveDbRow(), { durationsShown: false }).currentPosition, 5);
});

Deno.test("buildPublicLive: no row is idle with nothing but the server clock", () => {
  assertEquals(liveOf(null), { ...IDLE_LIVE, serverNow: "2026-06-01T12:00:00.000Z" });
  assertEquals(liveOf(liveDbRow({ state: "bogus" })).state, "idle");
});

Deno.test("buildPublicLive: an abandoned run reads as ended at its last activity, with no current row", () => {
  const live = liveOf(liveDbRow({ last_activity_at: "2026-05-31T23:00:00Z" }), { plannedMinutes: 135 });
  assertEquals(live.state, "ended");
  assertEquals(live.endedAt, "2026-05-31T23:00:00Z");
  assertEquals(live.currentPosition, null);
  assertEquals(live.currentStartedAt, null);
  assertEquals(live.pausedAt, null);
  assertEquals(live.showStartedAt, "2026-06-01T11:30:00Z");
});

Deno.test("buildPublicLive: an explicitly ended run reads as idle once the end is more than 12 hours old", () => {
  const recent = liveOf(liveDbRow({ state: "ended", ended_at: "2026-06-01T11:00:00Z", current_row_id: null }));
  assertEquals(recent.state, "ended");
  assertEquals(recent.endedAt, "2026-06-01T11:00:00Z");
  const old = liveOf(liveDbRow({ state: "ended", ended_at: "2026-05-31T23:59:00Z", current_row_id: null }), { plannedMinutes: 135 });
  assertEquals(old, IDLE_LIVE);
});

Deno.test("buildPublicLive guard: exactly the public keys, never an id, caller, run, step, keep_times or the log", () => {
  const rows = [
    leakyRow(),
    leakyRow({ state: "paused", paused_at: "2026-06-01T11:59:00Z" }),
    leakyRow({ last_activity_at: "2026-05-31T23:00:00Z" }), // abandoned
    leakyRow({ state: "ended", ended_at: "2026-06-01T11:00:00Z" }),
    leakyRow({ state: "ended", ended_at: "2026-05-31T23:00:00Z" }), // idle for good (followState idle branch)
    leakyRow({ state: "idle" }),
  ];
  for (const row of rows) {
    for (const durationsShown of [true, false]) {
      const live = liveOf(row, { plannedMinutes: 135, durationsShown });
      assertEquals(Object.keys(live).sort(), PUBLIC_LIVE_KEYS, row.state);
      assertNoSecrets(live, `${row.state} ${row.last_activity_at} ${row.ended_at}`);
    }
  }
});

const TIMER_KEYS = [
  "allowGerman", "date", "dateFormat", "kind", "live", "orgKind", "plannedMinutes", "rows", "sessions", "show", "timeZone",
  "updatedAt",
];

function timerInput(o: Partial<SnapshotInput> = {}) {
  return {
    ...input({ rows: LIVE_ROWS, ...o }),
    plannedMinutes: 135,
    timeZone: "Europe/Vienna",
    live: liveOf(liveDbRow(), { plannedMinutes: 135 }),
  };
}

Deno.test("buildTimerSnapshot: the callable rows only, in position order, with their lengths", () => {
  const snap = buildTimerSnapshot(timerInput({ rows: [...LIVE_ROWS].reverse() }));
  assertEquals(Object.keys(snap).sort(), TIMER_KEYS);
  assertEquals(snap.kind, "timer");
  assertEquals(snap.rows, [
    { position: 1, title: "Opening", durationSeconds: 300 },
    { position: 4, title: "No length", durationSeconds: 0 },
    { position: 5, title: "Speech", durationSeconds: 600 },
  ]);
  for (const r of snap.rows) assertEquals(Object.keys(r).sort(), ["durationSeconds", "position", "title"]);
  assertEquals(snap.show, { program: "Gala", subProgram: "Summer" });
  assertEquals(snap.date, "2026-06-20");
  assertEquals(snap.timeZone, "Europe/Vienna");
  assertEquals(snap.plannedMinutes, 135);
  assertEquals(snap.updatedAt, "2026-06-01T10:00:00+00:00");
  assertEquals(snap.orgKind, "production");
  assertEquals(snap.allowGerman, false);
  assertEquals(snap.live.currentPosition, 5);
  assertEquals(snap.live.plannedEndAt, "2026-06-01T13:45:00.000Z");
});

Deno.test("buildTimerSnapshot: every set session start, whatever the sheet or link shows", () => {
  const sheet = { ...input().sheet, builtin_columns: { time: { visible: false }, duration: { visible: false } } };
  const snap = buildTimerSnapshot(timerInput({ sheet, linkColumns: [] }));
  assertEquals(snap.sessions, [{ number: 1, start: "19:30:00" }, { number: 3, start: "22:00:00" }]);
  for (const s of snap.sessions) assertEquals(Object.keys(s).sort(), ["number", "start"]);
});

Deno.test("buildTimerSnapshot: Title hidden on the sheet empties every title", () => {
  const sheet = { ...input().sheet, builtin_columns: { title: { visible: false } } };
  const snap = buildTimerSnapshot(timerInput({ sheet }));
  assertEquals(snap.rows.map((r) => r.title), ["", "", ""]);
});

Deno.test("buildTimerSnapshot: no cells, no venue, no bands, and the link's columns are ignored", () => {
  const all = buildTimerSnapshot(timerInput());
  const none = buildTimerSnapshot(timerInput({ linkColumns: [] }));
  const cueOnly = buildTimerSnapshot(timerInput({ linkColumns: ["cue"] }));
  assertEquals(none, all);
  assertEquals(cueOnly, all);
  const json = JSON.stringify(all);
  for (const leak of ["Main hall", "Q1", "Q2", "Act one", "Doors", "Left out", "cells", "venue", "columns"]) {
    assertEquals(json.includes(leak), false, leak);
  }
  assertNoSecrets(all, "timer");
});

Deno.test("sheet snapshot: carries kind, zone and the live block, never a row id", () => {
  const live = liveOf(leakyRow(), { plannedMinutes: 135 });
  const snap = buildPublicSnapshot(input({ rows: LIVE_ROWS, live }));
  assertEquals(snap.kind, "sheet");
  assertEquals(snap.timeZone, "Europe/Vienna");
  assertEquals(snap.live, live);
  assertNoSecrets(snap, "sheet");
});

Deno.test("sheet snapshot: Time and Length hidden strip the live block's timing even if handed one with it", () => {
  const live = liveOf(liveDbRow(), { plannedMinutes: 135 });
  const sheet = { ...input().sheet, builtin_columns: { time: { visible: false }, duration: { visible: false } } };
  const snap = buildPublicSnapshot(input({ sheet, rows: LIVE_ROWS, live }));
  for (const field of TIMING_FIELDS) assertEquals(snap.live[field], null, field);
  assertEquals(snap.live.currentPosition, 5);
  assertEquals(snap.live.state, "live");
});

Deno.test("the snapshot carries the workspace date and time format", () => {
  const us = { dateOrder: "mdy", clock: "h12" } as const;
  assertEquals(buildPublicSnapshot(input({ dateFormat: us })).dateFormat, us);
  assertEquals(buildTimerSnapshot(timerInput({ dateFormat: us })).dateFormat, us);
});
