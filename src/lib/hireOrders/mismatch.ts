import type { OrderData } from "./types";

export type MismatchKey = "artist_name" | "venue" | "date";
export interface OrderMismatch { key: MismatchKey; orderValue: string; linkedValue: string }

const KEYS: MismatchKey[] = ["artist_name", "venue", "date"];

const clean = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Where a hire order's own artist name, venue or date (the values printed on its PDF)
 * no longer match its linked artist or show date. A key is compared only when both
 * sides have a value, so a manual or imported order with no link never warns. Dates
 * are compared only when both are YYYY-MM-DD.
 */
export function orderMismatches(
  data: OrderData,
  linked: { artistName: string | null; venue: string | null; date: string | null },
): OrderMismatch[] {
  const linkedByKey: Record<MismatchKey, string> = {
    artist_name: clean(linked.artistName),
    venue: clean(linked.venue),
    date: clean(linked.date),
  };
  const out: OrderMismatch[] = [];
  for (const key of KEYS) {
    const orderValue = clean(data[key]?.value);
    const linkedValue = linkedByKey[key];
    if (!orderValue || !linkedValue || orderValue === linkedValue) continue;
    // Show dates are YYYY-MM-DD. A typed or imported order date in another format
    // (24.05.2027) can't be compared as text, so it never warns.
    if (key === "date" && !(ISO_DATE.test(orderValue) && ISO_DATE.test(linkedValue))) continue;
    out.push({ key, orderValue, linkedValue });
  }
  return out;
}
