import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { analyticsLogsUrl, metricsSql } from "./analyticsApi.ts";

Deno.test("analyticsLogsUrl targets the /logs endpoint, not the removed logs.all", () => {
  // Supabase removed logs.all (410 since late Sep 2026). Calling it emptied health_daily for
  // 73 days before anyone noticed, so the path is pinned here.
  const u = new URL(analyticsLogsUrl(
    "proj",
    new Date("2026-12-05T00:00:00Z"),
    new Date("2026-12-06T00:00:00Z"),
    "select 1",
  ));
  assertEquals(u.origin + u.pathname, "https://api.supabase.com/v1/projects/proj/analytics/endpoints/logs");
  assertEquals(u.searchParams.get("iso_timestamp_start"), "2026-12-05T00:00:00.000Z");
  assertEquals(u.searchParams.get("iso_timestamp_end"), "2026-12-06T00:00:00.000Z");
  assertEquals(u.searchParams.get("sql"), "select 1");
});

Deno.test("metricsSql is ClickHouse over the unified logs table", () => {
  const sql = metricsSql(10);
  // The new endpoint has one `logs` table filtered by `source`; the old per-source tables and
  // BigQuery unnest() joins are gone.
  assertStringIncludes(sql, "from logs");
  assertStringIncludes(sql, "source = 'function_edge_logs'");
  assertEquals(sql.includes("unnest"), false);
  // Microsecond epoch, so analyticsTime.ts reads it unambiguously. The raw column is a
  // zone-less string ("2026-12-05T23:50:43.989000") that `new Date()` would read as local time.
  assertStringIncludes(sql, "toUnixTimestamp64Micro(timestamp) as timestamp");
  assertStringIncludes(sql, "limit 10");
});
