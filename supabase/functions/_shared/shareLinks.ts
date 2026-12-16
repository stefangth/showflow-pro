// Run of show share links: kinds, limits, token minting and hashing, and the
// per-link column rules shared by run-of-show-ops (writes links) and
// run-of-show-view (reads them).
//
// Tokens are stored hashed: the table keeps only `token_hash`, the lowercase hex
// SHA-256 of the UTF-8 token (twin of SQL `run_of_show_share_token_hash`). The raw
// token leaves the server once, in the link_create answer. Never log either.

/** Every kind the table check allows (`run_of_show_share_links_kind`). */
export const LINK_KINDS = ["sheet", "timer"] as const;
export type LinkKind = typeof LINK_KINDS[number];
/** Kinds the edge accepts today. B2 adds "timer". */
export const ENABLED_LINK_KINDS: readonly string[] = ["sheet"];
/** Longest link name after trim (`run_of_show_share_links_name_shape`). */
export const LINK_NAME_MAX = 60;
/** Most keys in a link's `columns` (`run_of_show_link_columns_valid`). */
export const LINK_COLUMNS_MAX = 16;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** 32 bytes from crypto.getRandomValues as 64 lowercase hex: the same shape as MVP tokens. */
export function newShareToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

/** SHA-256 of the UTF-8 token, lowercase hex. The only way any code turns a token into a key. */
export async function hashShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return hex(new Uint8Array(digest));
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const BUILTIN_KEYS = ["time", "duration", "title", "artists"];

/** Department column keys of a sheet in array order, hidden ones included, built-in names dropped. */
function departmentKeys(sheetColumns: unknown, visibleOnly: boolean): string[] {
  if (!Array.isArray(sheetColumns)) return [];
  const out: string[] = [];
  for (const c of sheetColumns) {
    if (!isRecord(c) || typeof c.key !== "string" || c.key.length < 1 || c.key.length > 64) continue;
    if (visibleOnly && c.visible !== true) continue;
    if (BUILTIN_KEYS.includes(c.key) || out.includes(c.key)) continue;
    out.push(c.key);
  }
  return out;
}

/** True unless `builtin[key].visible` is exactly false. */
function builtinVisible(builtin: unknown, key: string): boolean {
  return !(isRecord(builtin) && isRecord(builtin[key]) && builtin[key].visible === false);
}

/**
 * Twin of SQL run_of_show_visible_link_keys (pinned by the same fixtures as pgTAP):
 * "time" and "duration" unless hidden on the sheet, "title" always (even when the
 * sheet hides it; the sheet still hides it on read), then every department key with
 * visible = true in sheet array order. Never "artists". Bad shapes read as the
 * default sheet. Result order: time, duration, title, department keys.
 */
export function visibleLinkKeys(sheetColumns: unknown, builtin: unknown): string[] {
  const out = ["time", "duration", "title"].filter((key) => key === "title" || builtinVisible(builtin, key));
  return [...out, ...departmentKeys(sheetColumns, true)];
}

/**
 * True when `raw` passes the body checks for `columns`: an array of strings, no
 * "artists", at most LINK_COLUMNS_MAX entries. Shape only; no sheet is needed.
 */
export function isLinkColumnsShape(raw: unknown): raw is string[] {
  return Array.isArray(raw) &&
    raw.length <= LINK_COLUMNS_MAX &&
    raw.every((k) => typeof k === "string") &&
    !raw.includes("artists");
}

/**
 * Dedupe, drop keys not on the sheet (built-ins time, duration, title, or any
 * department key, hidden ones included so they come back when the sheet shows them
 * again), add "title" in front when missing. Returns null when the input is not an
 * array of strings, holds "artists", or exceeds LINK_COLUMNS_MAX (before or after
 * "title" is added).
 */
export function normalizeLinkColumns(raw: unknown, sheetColumns: unknown): string[] | null {
  if (!isLinkColumnsShape(raw)) return null;
  const onSheet = new Set(["time", "duration", "title", ...departmentKeys(sheetColumns, false)]);
  const out: string[] = [];
  for (const key of raw) if (onSheet.has(key) && !out.includes(key)) out.push(key);
  if (!out.includes("title")) out.unshift("title");
  return out.length > LINK_COLUMNS_MAX ? null : out;
}
