import { assertEquals } from "../_shared/test-asserts.ts";
import { bindFakeRpc, makeFakeDeps, setFakeRpc } from "../_shared/testing.ts";
import { throttleBucket } from "./snapshot.ts";
import {
  bucketKey,
  charge,
  claimAll,
  LIMITS,
  linkBucket,
  type LiveDbRow,
  THROTTLE_WINDOW_SECONDS,
} from "./throttle.ts";
import { followState } from "../_shared/runOfShow/live.ts";
import { liveStateFromRow } from "./liveRow.ts";

const IP = "203.0.113.9";
const KEY = "service-key";
const TOKEN_HASH = "e".repeat(64);

Deno.test("limits are the spec's values, per 60 seconds", () => {
  assertEquals(LIMITS, { ip: 1500, miss: 30, link: 120, live: 1200, token: 3000 });
  assertEquals(THROTTLE_WINDOW_SECONDS, 60);
});

Deno.test("bucket 1 keeps today's key, so its counters carry over", async () => {
  assertEquals(await bucketKey("ip", { ip: IP }, KEY), await throttleBucket(IP, KEY));
});

Deno.test("each bucket has its own prefix and a keyed 64 hex digest", async () => {
  const prefixes: Record<string, string> = {
    ip: "ros-view:",
    miss: "ros-view-miss:",
    link: "ros-view-link:",
    live: "ros-view-live:",
    token: "ros-view-token:",
  };
  for (const name of ["ip", "miss", "link", "live", "token"] as const) {
    const k = await bucketKey(name, { ip: IP, tokenHash: TOKEN_HASH }, KEY);
    assertEquals(k.startsWith(prefixes[name]), true, name);
    assertEquals(/^[a-z-]+:[0-9a-f]{64}$/.test(k), true, name);
    assertEquals(k.includes(IP), false, name);
    assertEquals(k.includes(TOKEN_HASH), false, name);
  }
});

Deno.test("link and live are per token hash and IP; token is per token hash only", async () => {
  const other = "f".repeat(64);
  for (const name of ["link", "live"] as const) {
    const a = await bucketKey(name, { ip: IP, tokenHash: TOKEN_HASH }, KEY);
    assertEquals(a === await bucketKey(name, { ip: "203.0.113.10", tokenHash: TOKEN_HASH }, KEY), false);
    assertEquals(a === await bucketKey(name, { ip: IP, tokenHash: other }, KEY), false);
  }
  const t = await bucketKey("token", { ip: IP, tokenHash: TOKEN_HASH }, KEY);
  assertEquals(t, await bucketKey("token", { ip: "203.0.113.10", tokenHash: TOKEN_HASH }, KEY));
  assertEquals(t === await bucketKey("token", { ip: IP, tokenHash: other }, KEY), false);
  // Same message, so the digests are equal; the buckets still differ by prefix.
  assertEquals(
    (await bucketKey("link", { ip: IP, tokenHash: TOKEN_HASH }, KEY)).split(":")[1] ===
      (await bucketKey("live", { ip: IP, tokenHash: TOKEN_HASH }, KEY)).split(":")[1],
    true,
  );
  // The service role key keys the digest.
  assertEquals(t === await bucketKey("token", { ip: IP, tokenHash: TOKEN_HASH }, "other-key"), false);
});

Deno.test("a token bucket without a token hash throws rather than sharing one key", async () => {
  for (const name of ["link", "live", "token"] as const) {
    let threw = false;
    try {
      await bucketKey(name, { ip: IP }, KEY);
    } catch {
      threw = true;
    }
    assertEquals(threw, true, name);
  }
});

type Answer = boolean | "error" | "throw";

function fake(answers: Record<string, Answer>) {
  const f = makeFakeDeps({});
  const original = bindFakeRpc(f.client);
  setFakeRpc(f.client, (name, params) => {
    const recorded = original(name, params);
    if (name !== "claim_public_link_slot") return recorded;
    const a = answers[(params as { p_bucket: string }).p_bucket] ?? true;
    if (a === "throw") throw new Error("network");
    return recorded.then(() => a === "error" ? { data: null, error: { message: "boom" } } : { data: a, error: null });
  });
  const claimed = () =>
    f.calls.filter((c) => c.table === "rpc:claim_public_link_slot").map((c) => c.args[0] as {
      p_bucket: string;
      p_limit: number;
      p_window_seconds: number;
    });
  return { ...f, claimed };
}

Deno.test("claimAll claims in order with each bucket's limit and the 60 s window", async () => {
  const f = fake({});
  const ok = await claimAll(f.deps, [{ name: "ip", key: "a" }, { name: "live", key: "b" }, { name: "token", key: "c" }]);
  assertEquals(ok, true);
  assertEquals(f.claimed(), [
    { p_bucket: "a", p_limit: 1500, p_window_seconds: 60 },
    { p_bucket: "b", p_limit: 1200, p_window_seconds: 60 },
    { p_bucket: "c", p_limit: 3000, p_window_seconds: 60 },
  ]);
});

Deno.test("claimAll stops at the first refusal and charges nothing after it", async () => {
  const f = fake({ b: false });
  const ok = await claimAll(f.deps, [{ name: "ip", key: "a" }, { name: "link", key: "b" }, { name: "token", key: "c" }]);
  assertEquals(ok, false);
  assertEquals(f.claimed().map((c) => c.p_bucket), ["a", "b"]);
});

Deno.test("claimAll fails open on an RPC error, a thrown call or no data, and keeps charging", async () => {
  for (const a of ["error", "throw"] as const) {
    const f = fake({ a });
    assertEquals(await claimAll(f.deps, [{ name: "ip", key: "a" }, { name: "token", key: "c" }]), true);
    assertEquals(f.claimed().map((c) => c.p_bucket), ["a", "c"]);
  }
  const f = makeFakeDeps({});
  const original = bindFakeRpc(f.client);
  setFakeRpc(f.client, (name, params) => original(name, params).then(() => ({ data: null, error: null })));
  assertEquals(await claimAll(f.deps, [{ name: "ip", key: "a" }]), true);
});

Deno.test("charge builds the keys from the service role key; with none it fails open and claims nothing", async () => {
  const withKey = makeFakeDeps({ envVars: { SUPABASE_SERVICE_ROLE_KEY: KEY } });
  bindFakeRpc(withKey.client);
  assertEquals(await charge(withKey.deps, ["ip", "token"], { ip: IP, tokenHash: TOKEN_HASH }), true);
  const buckets = withKey.calls.filter((c) => c.table === "rpc:claim_public_link_slot")
    .map((c) => (c.args[0] as { p_bucket: string }).p_bucket);
  assertEquals(buckets, [await throttleBucket(IP, KEY), await bucketKey("token", { ip: IP, tokenHash: TOKEN_HASH }, KEY)]);

  const noKey = makeFakeDeps({});
  bindFakeRpc(noKey.client);
  assertEquals(await charge(noKey.deps, ["ip"], { ip: IP }), true);
  assertEquals(noKey.calls.some((c) => c.table === "rpc:claim_public_link_slot"), false);
});

const NOW = Date.parse("2026-06-01T12:00:00Z");

function liveRow(o: Partial<LiveDbRow> = {}): LiveDbRow {
  return {
    state: "live",
    current_row_id: "r1",
    current_started_at: "2026-06-01T11:59:00Z",
    paused_at: null,
    paused_seconds: 0,
    show_started_at: "2026-06-01T11:00:00Z",
    planned_start_at: "2026-06-01T11:00:00Z",
    ended_at: null,
    last_activity_at: "2026-06-01T11:59:00Z",
    updated_at: "2026-06-01T11:59:00Z",
    ...o,
  };
}

/** The bucket the handler picks: from the state it followed once after readLiveRow. */
const bucketFor = (row: LiveDbRow | null) => linkBucket(followState(liveStateFromRow(row, "s1"), NOW));

Deno.test("live for the throttle means running after followState (abandoned is not live)", () => {
  assertEquals(bucketFor(liveRow()), "live");
  assertEquals(bucketFor(liveRow({ state: "paused", paused_at: "2026-06-01T11:59:30Z" })), "live");
  assertEquals(bucketFor(liveRow({ state: "idle" })), "link");
  assertEquals(bucketFor(liveRow({ state: "ended", ended_at: "2026-06-01T11:59:00Z" })), "link");
  assertEquals(bucketFor(null), "link");
  assertEquals(bucketFor(liveRow({ state: "bogus" })), "link");
  // Abandoned: no activity for 12 hours or more, or none recorded.
  assertEquals(bucketFor(liveRow({ last_activity_at: "2026-05-31T23:00:00Z" })), "link");
  assertEquals(bucketFor(liveRow({ last_activity_at: "2026-06-01T00:00:00Z" })), "link");
  assertEquals(bucketFor(liveRow({ last_activity_at: "2026-06-01T00:00:01Z" })), "live");
  assertEquals(bucketFor(liveRow({ last_activity_at: null })), "link");
});

Deno.test("charge fails open when deriving a key throws: logs, claims nothing, allows", async () => {
  const f = makeFakeDeps({ envVars: { SUPABASE_SERVICE_ROLE_KEY: KEY } });
  bindFakeRpc(f.client);
  const lines: string[] = [];
  const orig = console.error;
  console.error = (...args: unknown[]) => { lines.push(args.map((a) => typeof a === "string" ? a : JSON.stringify(a)).join(" ")); };
  try {
    // A token bucket with no token hash makes bucketKey reject.
    assertEquals(await charge(f.deps, ["ip", "token"], { ip: IP }), true);
    // crypto.subtle failing outright fails open too.
    const subtle = crypto.subtle;
    Object.defineProperty(crypto, "subtle", { value: { importKey: () => { throw new Error("no crypto"); } }, configurable: true });
    try {
      assertEquals(await charge(f.deps, ["ip"], { ip: IP }), true);
    } finally {
      Object.defineProperty(crypto, "subtle", { value: subtle, configurable: true });
    }
  } finally {
    console.error = orig;
  }
  assertEquals(f.calls.some((c) => c.table === "rpc:claim_public_link_slot"), false);
  assertEquals(lines.filter((l) => l.includes("throttle failed open")).length, 2);
  assertEquals(lines.some((l) => l.includes(IP)), false);
});
