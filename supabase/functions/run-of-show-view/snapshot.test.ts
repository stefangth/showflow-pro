import { assertEquals } from "../_shared/test-asserts.ts";
import {
  buildPublicSnapshot,
  clientIp,
  etagFor,
  ifNoneMatchHits,
  MAX_PUBLIC_COLUMNS,
  SNAPSHOT_VERSION,
  type EtagParts,
  type SnapshotInput,
  throttleBucket,
} from "./snapshot.ts";

function input(overrides: Partial<SnapshotInput> = {}): SnapshotInput {
  return {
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
    ...overrides,
  };
}

Deno.test("buildPublicSnapshot keeps visible columns in order and only their string cells", () => {
  const snap = buildPublicSnapshot(input());
  assertEquals(snap, {
    show: { program: "Gala", subProgram: "Summer" },
    date: "2026-06-20",
    venue: "Main hall",
    sessions: [{ number: 1, start: "19:30:00" }, { number: 3, start: "22:00:00" }],
    columns: [
      { key: "cue", label: "Cue", width: 120 },
      { key: "light", label: "Light", width: 140 },
    ],
    rows: [
      { position: 0, kind: "section", title: "Act one", durationSeconds: null, timed: true, cells: {} },
      { position: 1, kind: "item", title: "Opening", durationSeconds: 300, timed: true, cells: { cue: "Q1" } },
      { position: 2, kind: "note", title: "Doors close", durationSeconds: null, timed: true, cells: { light: "blue" } },
    ],
    updatedAt: "2026-06-01T10:00:00+00:00",
    orgKind: "production",
    allowGerman: false,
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
  assertEquals(snap.columns, [{ key: "cue", label: "Cue", width: 120 }]);
  assertEquals(snap.rows, [{ position: 1, kind: "item", title: "ok", durationSeconds: 60, timed: true, cells: {} }]);
});

Deno.test("buildPublicSnapshot caps visible columns", () => {
  const columns = Array.from({ length: MAX_PUBLIC_COLUMNS + 3 }, (_, i) => ({
    key: `c${i}`, label: `C${i}`, width: 100, visible: true,
  }));
  const snap = buildPublicSnapshot(input({ sheet: { updated_at: "u", columns } }));
  assertEquals(snap.columns.length, MAX_PUBLIC_COLUMNS);
  assertEquals(snap.columns[MAX_PUBLIC_COLUMNS - 1].key, `c${MAX_PUBLIC_COLUMNS - 1}`);
});

Deno.test("buildPublicSnapshot handles a sheet whose columns are not an array", () => {
  const snap = buildPublicSnapshot(input({ sheet: { updated_at: "u", columns: { cue: true } } }));
  assertEquals(snap.columns, []);
  assertEquals(snap.rows[1].cells, {});
});

// Tokens are stored unhashed (spec, Public share function). Adding any key here, a
// download, or artist names to the public view requires hashing
// `run_of_show_share_links.token` first and a privacy policy and Trust Center change.
// Do not update this list without that. `timed` (snapshot version 2) is the exception
// the run of show timing plan made: it only says whether a row already shown counts
// toward the total, and adds nothing about people.
Deno.test("payload guard: the snapshot carries exactly the allowed keys at every level", () => {
  const snap = buildPublicSnapshot(input());
  const keys = (o: object) => Object.keys(o).sort();
  assertEquals(keys(snap), [
    "allowGerman", "columns", "date", "orgKind", "rows", "sessions", "show", "updatedAt", "venue",
  ]);
  assertEquals(keys(snap.show), ["program", "subProgram"]);
  for (const c of snap.columns) assertEquals(keys(c), ["key", "label", "width"]);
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

Deno.test("SNAPSHOT_VERSION is 2 since rows carry timed", () => {
  assertEquals(SNAPSHOT_VERSION, "2");
});

const BASE_PARTS: EtagParts = {
  sheetUpdatedAt: "2026-06-01T10:00:00+00:00",
  showDateUpdatedAt: "2026-05-01T10:00:00+00:00",
  showUpdatedAt: "2026-04-01T10:00:00+00:00",
  orgKind: "production",
  allowGerman: false,
};

Deno.test("etagFor is a stable weak ETag", async () => {
  const a = await etagFor(BASE_PARTS);
  const b = await etagFor({ ...BASE_PARTS });
  assertEquals(a, b);
  assertEquals(/^W\/"[0-9a-f]{32}"$/.test(a), true);
});

Deno.test("etagFor changes when any one input changes", async () => {
  const base = await etagFor(BASE_PARTS);
  const variants: EtagParts[] = [
    { ...BASE_PARTS, sheetUpdatedAt: "2026-06-01T10:00:01+00:00" },
    { ...BASE_PARTS, showDateUpdatedAt: "2026-05-01T10:00:01+00:00" },
    { ...BASE_PARTS, showUpdatedAt: "2026-04-01T10:00:01+00:00" },
    { ...BASE_PARTS, orgKind: "staffing" },
    { ...BASE_PARTS, allowGerman: true },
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
