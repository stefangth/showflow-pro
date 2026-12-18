import { formatDateDMY } from "@/lib/dates";

export const slugify = (s: string): string =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function formatLastActivity(iso: string | null): string {
  if (!iso) return "—";
  return formatDateDMY(new Date(iso));
}
