import type { Deps } from "./deps.ts";

/**
 * Shared plumbing for the Supabase Analytics / Management API, used by both
 * platform-edge-metrics (the live System Health panel) and health-rollup (the durable daily
 * rollup). Kept here rather than duplicated: a fix to the slug lookup would otherwise have to
 * land twice, and the two would drift the moment one was patched.
 *
 * Timestamp handling lives next door in analyticsTime.ts.
 */

/**
 * One per-invocation row from the `function_edge_logs` source. Rows are keyed by `function_id`
 * (a UUID): there is NO function slug in the log, which is why fetchFnSlugs exists. `timestamp`
 * is a MICROSECOND epoch integer because metricsSql asks for one; read every timestamp through
 * analyticsTime.ts rather than passing it to `new Date()`.
 */
export interface AnalyticsRow {
  function_id?: string;
  status_code?: number;
  execution_time_ms?: number | null;
  timestamp?: number | string;
}

/**
 * URL for one Analytics query. The endpoint is `/analytics/endpoints/logs`: Supabase removed
 * the old `logs.all` (it answers 410), and calling it silently emptied the uptime bar for
 * months, because health-rollup aborts without writing on any upstream error.
 *
 * The range must be 24 hours or less (longer is a validation error); callers split by day.
 */
export function analyticsLogsUrl(ref: string, start: Date, end: Date, sql: string): string {
  return `https://api.supabase.com/v1/projects/${ref}/analytics/endpoints/logs` +
    `?iso_timestamp_start=${encodeURIComponent(start.toISOString())}` +
    `&iso_timestamp_end=${encodeURIComponent(end.toISOString())}` +
    `&sql=${encodeURIComponent(sql)}`;
}

/**
 * The per-invocation metrics query, in ClickHouse SQL over the unified `logs` table (the only
 * dialect the /logs endpoint accepts). Every field lives in the `log_attributes` string map,
 * so numbers are cast here. `timestamp` is returned as a microsecond epoch: the raw column is
 * a zone-less string that `new Date()` would read as LOCAL time. Verified against production
 * logs 2026-12-06.
 *
 * `limit` is the only thing that varies between callers: platform-edge-metrics samples recent
 * runs for the live panel, health-rollup has to count a whole day across every function, and
 * a limit set too low there silently under-counts.
 */
export const metricsSql = (limit: number): string =>
  "select log_attributes['function_id'] as function_id, " +
  "toInt32OrZero(log_attributes['response.status_code']) as status_code, " +
  "toFloat64OrNull(log_attributes['execution_time_ms']) as execution_time_ms, " +
  "toUnixTimestamp64Micro(timestamp) as timestamp " +
  "from logs where source = 'function_edge_logs' " +
  `order by timestamp desc limit ${limit}`;

/** Project ref from a SUPABASE_URL, for the Management API path. */
export function deriveRef(url?: string): string | null {
  const m = (url ?? "").match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i);
  return m ? m[1] : null;
}

/**
 * function_id -> slug, from the Management API (GET /v1/projects/{ref}/functions returns a
 * bare array of { id, slug, name, ... }). The Analytics log rows carry only the UUID; there is
 * no function_name column, so this is the only way to label them.
 *
 * Best-effort by design: on any failure it returns an empty map and callers fall back to the
 * raw id, which still yields usable (if ugly) data rather than blanking the panel or dropping
 * a day of the uptime bar over a name-resolution outage.
 */
export async function fetchFnSlugs(deps: Deps, ref: string, token: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const res = await deps.fetch(`https://api.supabase.com/v1/projects/${ref}/functions`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return map;
    const parsed = await res.json().catch(() => null);
    const list = Array.isArray(parsed) ? parsed : ((parsed as { functions?: unknown } | null)?.functions ?? []);
    for (const f of list as Array<{ id?: string; slug?: string; name?: string }>) {
      const label = f?.slug ?? f?.name;
      if (f?.id && label) map.set(f.id, label);
    }
  } catch (_e) { /* degrade to id labels */ }
  return map;
}
