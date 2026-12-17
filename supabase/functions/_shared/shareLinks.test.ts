import { assertEquals } from "./test-asserts.ts";
import {
  ENABLED_LINK_KINDS,
  hashShareToken,
  LINK_COLUMNS_MAX,
  LINK_KINDS,
  LINK_NAME_MAX,
  newShareToken,
  normalizeLinkColumns,
  visibleLinkKeys,
} from "./shareLinks.ts";

Deno.test("shareLinks: constants match the table checks", () => {
  assertEquals([...LINK_KINDS], ["sheet", "timer"]);
  assertEquals([...ENABLED_LINK_KINDS], ["sheet", "timer"]);
  assertEquals(LINK_NAME_MAX, 60);
  assertEquals(LINK_COLUMNS_MAX, 16);
});

Deno.test("shareLinks: newShareToken is 64 lowercase hex and differs per call", () => {
  const a = newShareToken();
  const b = newShareToken();
  assertEquals(/^[0-9a-f]{64}$/.test(a), true);
  assertEquals(/^[0-9a-f]{64}$/.test(b), true);
  assertEquals(a === b, false);
});

Deno.test("shareLinks: hashShareToken matches the SQL vector", async () => {
  // Shared with pgTAP: run_of_show_share_token_hash('0123456789abcdef' x 4).
  assertEquals(
    await hashShareToken("0123456789abcdef".repeat(4)),
    "a8ae6e6ee929abea3afcfc5258c8ccd6f85273e0d4626d26c7279f3250f77c8e",
  );
  assertEquals(/^[0-9a-f]{64}$/.test(await hashShareToken(newShareToken())), true);
});

// Fixtures copied verbatim from supabase/tests/run_of_show_share_link_columns.test.sql
// ("visible link keys" cases of run_of_show_visible_link_keys).
Deno.test("shareLinks: visibleLinkKeys matches the pgTAP fixtures", () => {
  assertEquals(visibleLinkKeys([], {}), ["time", "duration", "title"]);
  assertEquals(
    visibleLinkKeys(
      [
        { key: "light", label: "Light", width: 160, visible: true },
        { key: "sound", label: "Sound", width: 160, visible: false },
        { key: "cam", label: "Camera", width: 120, visible: true },
      ],
      { duration: { visible: false } },
    ),
    ["time", "title", "light", "cam"],
  );
  assertEquals(visibleLinkKeys([], { title: { visible: false }, time: { label: "Clock" } }), ["time", "duration", "title"]);
  assertEquals(
    visibleLinkKeys([{ key: "artists", label: "A", width: 160, visible: true }], { artists: { visible: true } }),
    ["time", "duration", "title"],
  );
  assertEquals(visibleLinkKeys(null, null), ["time", "duration", "title"]);
});

Deno.test("shareLinks: visibleLinkKeys needs visible exactly true and a 1 to 64 character key, each once", () => {
  assertEquals(
    visibleLinkKeys(
      [
        { key: "x", label: "X", width: 80, visible: "true" },
        { key: "", label: "Empty", width: 80, visible: true },
        { key: "k".repeat(65), label: "Long", width: 80, visible: true },
        { key: "cue", label: "Cue", width: 80, visible: true },
        { key: "cue", label: "Cue again", width: 80, visible: true },
        "garbage",
      ],
      { time: { visible: false } },
    ),
    ["duration", "title", "cue"],
  );
});

const SHEET_COLUMNS = [
  { key: "cue", label: "Cue", width: 120, visible: true },
  { key: "crew", label: "Crew only", width: 200, visible: false },
  { key: "light", label: "Light", width: 140, visible: true },
];

Deno.test("shareLinks: normalizeLinkColumns adds title, dedupes, drops unknown keys, refuses artists, refuses 17", () => {
  // Title added in front, duplicates once, unknown keys dropped; a hidden sheet column stays.
  assertEquals(normalizeLinkColumns(["cue", "cue", "gone", "crew", "time"], SHEET_COLUMNS), ["title", "cue", "crew", "time"]);
  assertEquals(normalizeLinkColumns(["light", "title"], SHEET_COLUMNS), ["light", "title"]);
  assertEquals(normalizeLinkColumns([], SHEET_COLUMNS), ["title"]);
  // Refusals.
  assertEquals(normalizeLinkColumns(["title", "artists"], SHEET_COLUMNS), null);
  assertEquals(normalizeLinkColumns("title", SHEET_COLUMNS), null);
  assertEquals(normalizeLinkColumns(["title", 3], SHEET_COLUMNS), null);
  assertEquals(normalizeLinkColumns(null, SHEET_COLUMNS), null);
  assertEquals(normalizeLinkColumns(Array.from({ length: 17 }, () => "cue"), SHEET_COLUMNS), null);
  assertEquals(normalizeLinkColumns(Array.from({ length: 16 }, () => "cue"), SHEET_COLUMNS), ["title", "cue"]);
});

Deno.test("shareLinks: normalizeLinkColumns never returns more than 16 keys once title is added", () => {
  const many = Array.from({ length: 16 }, (_, i) => ({ key: `c${i}`, label: `C${i}`, width: 80, visible: true }));
  assertEquals(normalizeLinkColumns(many.map((c) => c.key), many), null);
  assertEquals(normalizeLinkColumns(many.slice(0, 15).map((c) => c.key), many)?.length, 16);
});
