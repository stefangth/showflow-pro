import type { RunOfShowColumn } from "@/data/runOfShow";
import { RUN_OF_SHOW_LIMITS } from "./limits";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const DEFAULT_WIDTH = 160;

function randomSuffix(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** `col_` plus 8 lowercase alphanumerics, unique among the existing keys. */
export function newColumnKey(existing: RunOfShowColumn[]): string {
  const taken = new Set(existing.map((c) => c.key));
  for (;;) {
    const key = `col_${randomSuffix()}`;
    if (!taken.has(key)) return key;
  }
}

export function addColumn(
  cols: RunOfShowColumn[],
  label: string,
): RunOfShowColumn[] {
  if (cols.length >= RUN_OF_SHOW_LIMITS.columns) {
    throw new Error("run of show column limit reached");
  }
  return [
    ...cols,
    { key: newColumnKey(cols), label: label.trim(), width: DEFAULT_WIDTH, visible: true },
  ];
}

/** Swaps with the nearest visible neighbour, so a hidden column never makes a move look like a no-op. */
export function moveColumn(
  cols: RunOfShowColumn[],
  key: string,
  dir: -1 | 1,
): RunOfShowColumn[] {
  const from = cols.findIndex((c) => c.key === key);
  if (from < 0) return cols;
  let to = from + dir;
  while (to >= 0 && to < cols.length && !cols[to].visible) to += dir;
  if (to < 0 || to >= cols.length) return cols;
  const next = [...cols];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function removeColumn(
  cols: RunOfShowColumn[],
  key: string,
): RunOfShowColumn[] {
  return cols.filter((c) => c.key !== key);
}
