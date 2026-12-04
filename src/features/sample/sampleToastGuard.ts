const REFUSAL = "sample_read_only";

/** True when any of the given toast text parts is the raw sample-refusal code.
 *  Both toasters use it to drop a raw error toast at its source, so the calm
 *  refusal toast is the only one a visitor ever sees, whatever order callers fire in. */
export function isSampleRefusalText(...parts: unknown[]): boolean {
  return parts.some((p) => typeof p === "string" && p.includes(REFUSAL));
}
