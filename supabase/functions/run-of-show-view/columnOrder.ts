// The run of show column order rule, Deno copy. The app's copy is `effectiveOrder` in
// src/lib/runOfShow/columns.ts and the SQL twin lives in move_run_of_show_column. The
// runtimes cannot share an import, so a parity test in src/lib/runOfShow/columns.test.ts
// runs both on the same fixtures. Change all three together.
//
// No Deno or Node APIs here: the vitest parity test imports this file directly.

export const BUILTIN_COLUMN_KEYS = ["time", "duration", "title", "artists"] as const;
export type BuiltinColumnKey = (typeof BUILTIN_COLUMN_KEYS)[number];

export const isBuiltinKey = (key: string): key is BuiltinColumnKey =>
  (BUILTIN_COLUMN_KEYS as readonly string[]).includes(key);

/**
 * Every key in display order: stored keys first (unknown dropped, duplicates once); a
 * missing built-in goes in front of its nearest placed successor in the default order
 * (time, duration, title, artists, then the department keys), or at the end when none
 * is placed; missing department keys are appended in array order. Empty or bad input
 * gives the default order.
 */
export function effectiveOrder(columnOrder: unknown, departmentKeys: string[]): string[] {
  const defaults = [...BUILTIN_COLUMN_KEYS, ...departmentKeys.filter((k) => !isBuiltinKey(k))];
  const known = new Set(defaults);
  const out: string[] = [];
  if (Array.isArray(columnOrder)) {
    for (const k of columnOrder) {
      if (typeof k === "string" && known.has(k) && !out.includes(k)) out.push(k);
    }
  }
  BUILTIN_COLUMN_KEYS.forEach((b, i) => {
    if (out.includes(b)) return;
    const successor = defaults.slice(i + 1).find((k) => out.includes(k));
    if (successor === undefined) out.push(b);
    else out.splice(out.indexOf(successor), 0, b);
  });
  for (const k of defaults) if (!out.includes(k)) out.push(k);
  return out;
}
