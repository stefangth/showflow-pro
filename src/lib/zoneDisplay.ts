import { format } from "date-fns";
import { dfLocale, formatWallClock, parseDateOnly } from "@/lib/dates";
import { convertWallClock } from "@/lib/timeZones";

/**
 * Venue session times ("23:30") as the viewer's wall clock (in the viewer's 12 or 24 hour clock), joined like the venue line:
 * "00:30 Thu / 02:00 Thu". A time on another calendar day than the date names that day's
 * weekday, so a late London show seen from Berlin never reads as the same evening.
 */
export function sessionsInZone(dateKey: string, times: string[], venueZone: string, viewerZone: string): string {
  return times
    .map((hhmm) => {
      const c = convertWallClock(dateKey, hhmm.slice(0, 5), venueZone, viewerZone);
      const time = formatWallClock(c.time);
      if (!c.dayShift) return time;
      return `${time} ${format(parseDateOnly(c.dateKey), "EEE", { locale: dfLocale() })}`;
    })
    .join(" / ");
}
