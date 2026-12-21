import type { UpdateHireOrderDraftPatch } from "@/data/hireOrders";
import { feeCents } from "./feeBasis";
import type { EditableOrderFieldKey, FieldSource, OrderData } from "./types";

/** The order values the side panel and the order page let you edit in place. Role, cast,
 *  city, currency and notes stay on the full edit page ("Edit all"). */
export const INLINE_EDIT_KEYS = [
  "artist_name", "recipient_email", "venue", "date", "fee", "duration_min", "sessions",
] as const satisfies readonly EditableOrderFieldKey[];
export type InlineEditKey = (typeof INLINE_EDIT_KEYS)[number];

/** A snapshot value as the panel shows it: a string, list items joined, "" when absent. */
export function snapValue(data: OrderData, key: keyof OrderData): string {
  const v = data[key]?.value;
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return (v as unknown[]).join(" · ");
  return String(v);
}

/** Typed show times back into the list the PDF reads ("19:00 · 21:00", "19:00, 21:00"
 *  or one per line). The PDF only renders `sessions` when it is a list. Entries are
 *  show times, so a label containing a comma or "·" would split; that is accepted. */
export function parseSessions(raw: string): string[] {
  return raw.split(/\s*[·,;\n]\s*/).map((v) => v.trim()).filter(Boolean);
}

/** The `fee_amount` column for a snapshot fee: null when empty or not a plain number
 *  (an imported "1.200,50"), so a save never sends NaN. */
export function feeAmountOf(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(raw as string | number);
  return Number.isFinite(n) ? n : null;
}

/**
 * The patch for saving ONE value of a draft or ready order, matching what the full edit
 * page (`HireOrderEditPage`) sends when only that value changed:
 * - the value is tagged `manual` (a person typed it), or `showflow` when it was copied back
 *   from the linked date or artist;
 * - an emptied value stays an explicit blank (`""`, not a fallback to the linked value);
 * - `fee_basis` / `fee_per_date` are kept only while the fee is unchanged in cents
 *   (see `carryDerivedFeeFields` on the edit page);
 * - `fee_amount` follows `data.fee`, the currency falls back data, order, then EUR;
 * - `terms_variant` is left out, so the stored one is kept.
 */
export function applyInlineFieldEdit(
  data: OrderData,
  key: InlineEditKey,
  raw: string,
  currentCurrency: string | null,
  source: Extract<FieldSource, "manual" | "showflow"> = "manual",
): UpdateHireOrderDraftPatch {
  const value = raw.trim();
  const next: OrderData = { ...data, [key]: { value: key === "sessions" ? parseSessions(value) : value, source } };
  if (key === "fee" && feeCents(value) !== feeCents(data.fee?.value)) {
    delete next.fee_basis;
    delete next.fee_per_date;
  }
  const fee_amount = feeAmountOf(next.fee?.value);
  const fee_currency = (next.currency?.value as string | undefined) || currentCurrency || "EUR";
  return { data: next, fee_amount, fee_currency };
}
