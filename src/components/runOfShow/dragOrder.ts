export function sameOrder(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Takes the order produced by the current drag and clears it, so a later drag end that never
 * reordered anything sends nothing (and cannot replay a stale order over another editor's).
 */
export function takeDragOrder(ref: {
  current: string[] | null;
}): string[] | null {
  const ids = ref.current;
  ref.current = null;
  return ids;
}
