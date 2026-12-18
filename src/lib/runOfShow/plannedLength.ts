/** A date's planned length (show_dates.duration_minutes) as typed in the Edit schedule dialog.
 *  The column allows 1 minute to 24 hours. Input is hours and minutes, "2:00"; a bare number
 *  is read as minutes, so "90" is 1:30. */
export const PLANNED_LENGTH_MAX_MINUTES = 24 * 60;

/** Minutes for a typed value, null for an empty field, or "invalid". */
export function parsePlannedLength(input: string): number | null | "invalid" {
  const s = input.trim();
  if (s === "") return null;
  let minutes: number;
  const hm = /^(\d{1,2}):([0-5]\d)$/.exec(s);
  if (hm) {
    minutes = Number(hm[1]) * 60 + Number(hm[2]);
  } else if (/^\d{1,4}$/.test(s)) {
    minutes = Number(s);
  } else {
    return "invalid";
  }
  if (minutes < 1 || minutes > PLANNED_LENGTH_MAX_MINUTES) return "invalid";
  return minutes;
}

/** "2:00" for 120, "" for no length. */
export function formatPlannedLength(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}
