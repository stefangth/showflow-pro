import type { RunOfShowPublicSnapshot } from '@/data/runOfShow';
import { clampColumnWidth, type RunOfShowViewRow } from './viewModel';
import { BUILTIN_DEFAULT_WIDTH, type BuiltinLabels, type DisplayColumn } from './columns';
import { dateKeyIn } from '@/lib/timeZones';
import { computeTimeline, isUntimed } from './timing';
import { IDLE_POLL_SECONDS, LIVE_POLL_SECONDS } from './live';

/** The public page polls this often (seconds) while the sheet is not live or paused. */
export const PUBLIC_POLL_SECONDS = IDLE_POLL_SECONDS;
/** The public page polls this often (seconds) while the sheet is live or paused. */
export const PUBLIC_LIVE_POLL_SECONDS = LIVE_POLL_SECONDS;
/** The view function lets a browser reuse an answer this long (seconds). */
export const PUBLIC_CACHE_SECONDS = 15;
/**
 * Worst case a page that is already open keeps showing a revoked link: one poll interval plus
 * one cache window. A new visitor is refused at once.
 */
export const PUBLIC_REVOKE_LAG_SECONDS = PUBLIC_POLL_SECONDS + PUBLIC_CACHE_SECONDS;

/** Latest allowed share expiry, in days from today (in the date's zone). Mirrors run-of-show-ops/expiry.ts. */
export const SHARE_MAX_EXPIRY_DAYS = 90;

/** `day` plus `n` calendar days (pure date arithmetic, no time zone involved). */
export function addDaysToDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * First and last day a share link may expire on: today to today + 90, counted on the
 * calendar of `zone`, the date's zone (city, else workspace), like the edge.
 */
export function shareExpiryRange(now: Date, zone: string): { min: string; max: string } {
  const min = dateKeyIn(zone, now);
  return { min, max: addDaysToDay(min, SHARE_MAX_EXPIRY_DAYS) };
}

/** The `share_expiry` choices of the `run_of_show_defaults` setting. Mirrors run-of-show-ops/expiry.ts. */
export type ShareExpiryOption = 'day_after' | 'week_after' | 'show_day';

/**
 * Default expiry day, same rule as the edge (`defaultExpiryDay`). `day_after` (the default) is
 * the day after the show date, `week_after` the show date + 7, `show_day` the show date itself.
 * A day already past becomes tomorrow; for `day_after` and `week_after` a day equal to today
 * also becomes tomorrow (in `zone`). No show date means tomorrow. Capped at today + 90.
 */
export function defaultShareExpiryDay(
  showDate: string | null | undefined,
  now: Date,
  zone: string,
  option: ShareExpiryOption = 'day_after',
): string {
  const { min: today, max: latest } = shareExpiryRange(now, zone);
  const tomorrow = addDaysToDay(today, 1);
  if (!showDate) return tomorrow > latest ? latest : tomorrow;
  const show = showDate.slice(0, 10);
  let day: string;
  if (option === 'show_day') {
    day = show < today ? tomorrow : show;
  } else {
    day = addDaysToDay(show, option === 'week_after' ? 7 : 1);
    if (day <= today) day = tomorrow;
  }
  return day > latest ? latest : day;
}

/**
 * Rows of a public snapshot in the shape the read table renders. Rows are keyed by position
 * (the snapshot carries no ids) and never have artists. The anchor is a session start time, or
 * null for relative times only.
 */
export function publicViewRows(
  snapshot: RunOfShowPublicSnapshot,
  anchor: string | null,
): RunOfShowViewRow[] {
  const timed = snapshot.rows.map((r) => ({
    id: `p${r.position}`,
    kind: r.kind,
    durationSeconds: r.durationSeconds,
    // A snapshot from before the flag existed has no `timed`: read it as timed.
    timed: r.timed !== false,
  }));
  const timeline = computeTimeline(timed, anchor);
  return snapshot.rows.map((row, i) => ({
    id: timed[i].id,
    kind: row.kind,
    title: row.title,
    durationSeconds: row.durationSeconds,
    startClock: timeline[i].startClock,
    offsetSeconds: timeline[i].offsetSeconds,
    timed: !isUntimed(timed[i]),
    cells: row.cells,
    artists: [],
  }));
}

const PUBLIC_BUILTIN_KINDS = ['time', 'duration', 'title'] as const;
type PublicBuiltinKind = (typeof PUBLIC_BUILTIN_KINDS)[number];

function isPublicBuiltin(kind: unknown): kind is PublicBuiltinKind {
  return (PUBLIC_BUILTIN_KINDS as readonly unknown[]).includes(kind);
}

/**
 * The snapshot's columns as the read table renders them, in the order sent. A built-in
 * without a typed name (`label` null) gets the viewer's localized default. A cached v2
 * answer carries no `kind` and only department columns: every column reads as `cell`, behind
 * the default Time, Length and Title. Artists is never rendered, even if a payload had it.
 */
export function publicDisplayColumns(
  snapshot: Pick<RunOfShowPublicSnapshot, 'columns'>,
  labels: BuiltinLabels,
): DisplayColumn[] {
  // Read loosely: a v2 answer has no kind, and nothing from the network is trusted as typed.
  const raw = snapshot.columns as readonly { key: string; kind?: unknown; label?: unknown; width?: unknown }[];
  const legacy = raw.length > 0 && raw.every((c) => c.kind === undefined);
  const builtin = (kind: PublicBuiltinKind, label: unknown, width: unknown): DisplayColumn => ({
    key: kind,
    kind,
    label: typeof label === 'string' && label.trim() !== '' ? label : labels[kind],
    defaultLabel: labels[kind],
    customLabel: typeof label === 'string' && label.trim() !== '',
    width: clampColumnWidth(typeof width === 'number' ? width : BUILTIN_DEFAULT_WIDTH[kind]),
    visible: true,
  });

  const out: DisplayColumn[] = legacy ? PUBLIC_BUILTIN_KINDS.map((k) => builtin(k, null, null)) : [];
  for (const c of raw) {
    if (isPublicBuiltin(c.kind)) {
      out.push(builtin(c.kind, c.label, c.width));
    } else if (c.kind === undefined || c.kind === 'cell') {
      out.push({
        key: c.key,
        kind: 'cell',
        label: typeof c.label === 'string' ? c.label : '',
        defaultLabel: null,
        customLabel: false,
        width: clampColumnWidth(typeof c.width === 'number' ? c.width : Number.NaN),
        visible: true,
      });
    }
  }
  return out;
}

/** The start time of the given session, or null when that session is not set. */
export function publicAnchor(snapshot: RunOfShowPublicSnapshot, session: number): string | null {
  return snapshot.sessions.find((s) => s.number === session)?.start ?? null;
}
