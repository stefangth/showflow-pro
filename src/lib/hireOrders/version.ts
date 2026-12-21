/**
 * A hire order's version is its `updated_at`, as PostgREST returns it: a Postgres
 * timestamptz with up to six fraction digits (trailing zeros dropped). `Date` keeps
 * only milliseconds, so two saves within one millisecond would compare equal; this
 * compares whole seconds through `Date` and the fraction as microseconds.
 */
function toMicros(ts: string): number | null {
  const m = /^(.*T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6})\d*)?(.*)$/.exec(ts);
  if (!m) return null;
  const seconds = Date.parse(`${m[1]}${m[3] || "Z"}`);
  if (Number.isNaN(seconds)) return null;
  return seconds * 1000 + Number((m[2] ?? "").padEnd(6, "0"));
}

/** True when `a` is a strictly later version than `b`. False if either does not parse. */
export function isNewerVersion(a: string, b: string): boolean {
  const x = toMicros(a);
  const y = toMicros(b);
  return x !== null && y !== null && x > y;
}
