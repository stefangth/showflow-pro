// Pure helpers for run-of-show-view: the curated public snapshot, its ETag, the
// If-None-Match check, the client IP and the keyed throttle bucket.
//
// The snapshot is the whole public surface of a share link. It is built from an
// explicit allow-list: never spread a row. The payload guard test in
// snapshot.test.ts pins every key; read its comment before adding one.
import type { OrgKind } from "../_shared/orgKind.ts";
import { type BuiltinColumnKey, effectiveOrder, isBuiltinKey } from "./columnOrder.ts";

/** Bump whenever the snapshot shape changes, so cached ETags stop matching. */
export const SNAPSHOT_VERSION = "3";

/** At most this many visible department (`cell`) columns leave the server. */
export const MAX_PUBLIC_COLUMNS = 12;

/** Mirrors BUILTIN_DEFAULT_WIDTH in src/lib/runOfShow/columns.ts. */
const BUILTIN_DEFAULT_WIDTH: Record<BuiltinColumnKey, number> = { time: 80, duration: 96, title: 288, artists: 192 };
const BUILTIN_MIN_WIDTH = 80;
const BUILTIN_MAX_WIDTH = 480;

export type PublicColumnKind = "time" | "duration" | "title" | "cell";

/** At most this many rows are read and sent. */
export const MAX_PUBLIC_ROWS = 300;

export type PublicRowKind = "item" | "section" | "note";

/**
 * The public run of show snapshot. Mirrored by hand in src/data/runOfShow.ts.
 * No ids of any kind, no artist names, no planned duration, no city, no token.
 */
export interface RunOfShowPublicSnapshot {
  show: { program: string | null; subProgram: string | null };
  /** YYYY-MM-DD */
  date: string;
  venue: string | null;
  /** Only set sessions, in order; empty when Time is hidden. `start` is the Postgres time, e.g. "19:30:00". Row durations are null when Time and Length are both hidden. */
  sessions: { number: 1 | 2 | 3; start: string }[];
  /**
   * Visible display columns only, in the sheet's display order, built-ins included.
   * `label` is null for a built-in with no typed name (the page shows its own
   * localized default) and always a string for `cell`. Artists never appears.
   */
  columns: { key: string; kind: PublicColumnKind; label: string | null; width: number }[];
  rows: {
    position: number;
    kind: PublicRowKind;
    title: string;
    durationSeconds: number | null;
    /**
     * False only for an item left out of timing: it keeps its length and clock time
     * but does not push later rows and is not in the total. Sections and notes are
     * always true.
     */
    timed: boolean;
    /** Visible column keys only, string values only. */
    cells: Record<string, string>;
  }[];
  /** run_of_show_sheets.updated_at */
  updatedAt: string;
  orgKind: OrgKind;
  /** The language_packages entitlement. */
  allowGerman: boolean;
}

export interface SnapshotInput {
  sheet: { updated_at: string; columns: unknown; builtin_columns?: unknown; column_order?: unknown };
  showDate: {
    date: string;
    venue: string | null;
    session_1: string | null;
    session_2: string | null;
    session_3: string | null;
  };
  show: { program: string | null; sub_program: string | null };
  rows: Array<{
    position: number;
    kind: string;
    title: string;
    duration_seconds: number | null;
    /** run_of_show_rows.timed; anything but exactly false reads as true. */
    timed?: boolean | null;
    cells: unknown;
  }>;
  orgKind: OrgKind;
  allowGerman: boolean;
  /**
   * The share link's chosen column keys (run_of_show_share_links.columns). A column
   * goes out only if it is visible on the sheet and is "title" or in this list. Keys
   * of columns that no longer exist are ignored; "artists" is ignored.
   */
  linkColumns: string[];
}

const ROW_KINDS: readonly PublicRowKind[] = ["item", "section", "note"];
const isRowKind = (v: unknown): v is PublicRowKind => ROW_KINDS.includes(v as PublicRowKind);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

interface DepartmentColumn { key: string; label: string; width: number; visible: boolean }

/** Well-formed department columns in array order, hidden ones included (they still take part in ordering). */
function departmentColumns(raw: unknown): DepartmentColumn[] {
  if (!Array.isArray(raw)) return [];
  const out: DepartmentColumn[] = [];
  for (const c of raw) {
    if (!isRecord(c)) continue;
    if (typeof c.key !== "string" || typeof c.label !== "string" || typeof c.width !== "number") continue;
    // A department key may never be a built-in name (run_of_show_columns_valid); drop one defensively.
    if (isBuiltinKey(c.key) || out.some((d) => d.key === c.key)) continue;
    out.push({ key: c.key, label: c.label, width: c.width, visible: c.visible === true });
  }
  return out;
}

interface BuiltinColumn { label: string | null; width: number; visible: boolean }

/** One built-in's settings with bad fields dropped: label 1 to 100 characters after trim, width clamped. */
function builtinColumn(raw: unknown, key: BuiltinColumnKey): BuiltinColumn {
  const entry = isRecord(raw) && isRecord(raw[key]) ? raw[key] as Record<string, unknown> : {};
  const label = typeof entry.label === "string" && entry.label.trim().length >= 1 && entry.label.trim().length <= 100
    ? entry.label.trim()
    : null;
  const width = typeof entry.width === "number" && Number.isFinite(entry.width)
    ? Math.min(BUILTIN_MAX_WIDTH, Math.max(BUILTIN_MIN_WIDTH, entry.width))
    : BUILTIN_DEFAULT_WIDTH[key];
  return { label, width, visible: entry.visible !== false };
}

/**
 * Visible display columns in effective order, narrowed to the link's choice. Artists
 * is never public; hidden built-ins and hidden department columns are absent; a
 * column the link did not choose is absent, except Title (always on a link when the
 * sheet shows it); at most MAX_PUBLIC_COLUMNS `cell` entries, the first ones in
 * display order after the link filter.
 */
function publicColumns(sheet: SnapshotInput["sheet"], linkColumns: string[]): RunOfShowPublicSnapshot["columns"] {
  const chosen = new Set(linkColumns);
  chosen.add("title");
  chosen.delete("artists");
  const departments = departmentColumns(sheet.columns);
  const byKey = new Map(departments.map((d) => [d.key, d]));
  const out: RunOfShowPublicSnapshot["columns"] = [];
  let cells = 0;
  for (const key of effectiveOrder(sheet.column_order, departments.map((d) => d.key))) {
    if (isBuiltinKey(key)) {
      if (key === "artists" || !chosen.has(key)) continue;
      const b = builtinColumn(sheet.builtin_columns, key);
      if (b.visible) out.push({ key, kind: key, label: b.label, width: b.width });
      continue;
    }
    const d = byKey.get(key);
    if (!d || !d.visible || !chosen.has(d.key) || cells >= MAX_PUBLIC_COLUMNS) continue;
    cells += 1;
    out.push({ key: d.key, kind: "cell", label: d.label, width: d.width });
  }
  return out;
}

export function buildPublicSnapshot(input: SnapshotInput): RunOfShowPublicSnapshot {
  const columns = publicColumns(input.sheet, input.linkColumns);
  const visibleKeys = columns.filter((c) => c.kind === "cell").map((c) => c.key);
  // Hidden Title: item titles stay off the link. Sections and notes are bands and keep theirs.
  const titleShown = columns.some((c) => c.kind === "title");
  // Hidden Time: no session starts. Time and Length both hidden: no durations either.
  // Length hidden while Time shows keeps durations, since the start times are built from
  // them (and any two neighbouring start times give a duration away anyway).
  const timeShown = columns.some((c) => c.kind === "time");
  const durationsShown = timeShown || columns.some((c) => c.kind === "duration");

  const rows: RunOfShowPublicSnapshot["rows"] = [];
  for (const r of input.rows) {
    if (!isRowKind(r.kind)) continue;
    const cells: Record<string, string> = {};
    if (isRecord(r.cells)) {
      for (const key of visibleKeys) {
        const v = r.cells[key];
        if (typeof v === "string") cells[key] = v;
      }
    }
    rows.push({
      position: r.position,
      kind: r.kind,
      title: typeof r.title === "string" && (titleShown || r.kind !== "item") ? r.title : "",
      durationSeconds: durationsShown && typeof r.duration_seconds === "number" ? r.duration_seconds : null,
      timed: r.kind !== "item" || r.timed !== false,
      cells,
    });
  }

  const sessions: RunOfShowPublicSnapshot["sessions"] = [];
  const sd = input.showDate;
  ([[1, sd.session_1], [2, sd.session_2], [3, sd.session_3]] as const).forEach(([number, start]) => {
    if (timeShown && typeof start === "string" && start !== "") sessions.push({ number, start });
  });

  return {
    show: { program: input.show.program, subProgram: input.show.sub_program },
    date: sd.date,
    venue: sd.venue,
    sessions,
    columns,
    rows,
    updatedAt: input.sheet.updated_at,
    orgKind: input.orgKind,
    allowGerman: input.allowGerman,
  };
}

export interface EtagParts {
  sheetUpdatedAt: string;
  showDateUpdatedAt: string;
  showUpdatedAt: string;
  orgKind: OrgKind;
  allowGerman: boolean;
  /** The link's chosen column keys; order and duplicates do not change the ETag. */
  linkColumns: string[];
}

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Weak ETag over everything the snapshot is derived from. Row, column and session
 * edits bump the sheet's or the show date's updated_at (Task 1 triggers), a show
 * rename bumps the show's, so rows never have to be read to answer a 304. The
 * link's columns are part of it, so a column change made through link_update reaches
 * open pages at their next poll (within PUBLIC_REVOKE_LAG_SECONDS).
 * `version` exists for the test only; callers leave it at SNAPSHOT_VERSION.
 */
export async function etagFor(p: EtagParts, version: string = SNAPSHOT_VERSION): Promise<string> {
  const material = [
    version, p.sheetUpdatedAt, p.showDateUpdatedAt, p.showUpdatedAt, p.orgKind, String(p.allowGerman),
    [...new Set(p.linkColumns)].sort().join(","),
  ].join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return `W/"${hex(digest).slice(0, 32)}"`;
}

/** Weak comparison (RFC 9110 13.1.2): `W/` prefixes are ignored, `*` matches. */
export function ifNoneMatchHits(header: string | null, etag: string): boolean {
  if (!header) return false;
  const opaque = (tag: string) => (tag.startsWith("W/") ? tag.slice(2) : tag);
  const want = opaque(etag);
  for (const part of header.split(",")) {
    const tag = part.trim();
    if (tag === "*") return true;
    if (!/^(W\/)?"[^"]*"$/.test(tag)) continue;
    if (opaque(tag) === want) return true;
  }
  return false;
}

/** Expand an IPv6 literal to its first four 16-bit groups, or null when it is not plain IPv6. */
function ipv6Prefix64(raw: string): string | null {
  const addr = raw.split("%")[0];
  if (!addr.includes(":") || addr.includes(".")) return null;
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] === "" ? [] : halves[0].split(":");
  const tail = halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const groups = halves.length === 1 ? head : [...head, ...Array<string>(fill).fill("0"), ...tail];
  if (!groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":") + "::/64";
}

/**
 * The caller's address for throttling, "unknown" when no header carries one.
 * Precedence: `cf-connecting-ip` (set by Cloudflare, which overwrites any client
 * copy), then `x-real-ip`, then the leftmost `x-forwarded-for` entry as a last
 * resort: the client controls that one, so it can only ever be a fallback (the
 * rightmost entry may be an internal proxy that would merge every visitor into one
 * bucket). IPv6 addresses collapse to their /64 prefix so a caller cannot dodge the
 * limit by rotating within its own allocation.
 */
export function clientIp(headers: Headers): string {
  const cf = (headers.get("cf-connecting-ip") ?? "").trim();
  const real = (headers.get("x-real-ip") ?? "").trim();
  const xff = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ip = cf || real || xff;
  if (ip === "") return "unknown";
  return ipv6Prefix64(ip) ?? ip;
}

async function hmac(key: ArrayBuffer, message: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message));
}

const utf8 = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;

/**
 * Throttle bucket for an IP: `ros-view:` + HMAC-SHA-256(subkey, ip), where the
 * subkey is HMAC-SHA-256(serviceRoleKey, "public-link-throttle"). The raw IP never
 * leaves this function; rotating the service role key only resets the counters.
 */
export function throttleBucket(ip: string, serviceRoleKey: string): Promise<string> {
  return throttleKey("ros-view", ip, serviceRoleKey);
}

/**
 * Any throttle bucket: `<prefix>:` + HMAC-SHA-256(subkey, message), with the same
 * subkey as throttleBucket. The message (an IP, a token hash, or both) never leaves
 * this function. throttle.ts builds the per-bucket messages.
 */
export async function throttleKey(prefix: string, message: string, serviceRoleKey: string): Promise<string> {
  const subkey = await hmac(utf8(serviceRoleKey), "public-link-throttle");
  return `${prefix}:${hex(await hmac(subkey, message))}`;
}
