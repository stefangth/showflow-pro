/**
 * Short written date labels that follow the viewer's date order: month first reads
 * `Dec 30` / `Wed, Dec 30`; day first and year first keep `30 Dec` / `Wed 30 Dec`.
 * Month names and weekday names follow the app language (`dfLocale`). Numeric dates
 * and clock times live in `@/lib/dates`; these are the written forms in between.
 */
import { format } from 'date-fns';
import i18n from '@/i18n';
import { dfLocale, formatDateDMY, formatWallClock, getViewerFormat } from '@/lib/dates';
import { intlLocale } from '@/lib/formats';

const monthFirst = (): boolean => getViewerFormat().dateOrder === 'mdy';
/** German writes the day as an ordinal with a dot and puts a comma after the weekday:
 *  `Mittwoch, 30. Dezember`, `Mi., 30. Dez.`. */
const german = (): boolean => dfLocale() !== undefined;

/** The day first pattern for the app language. */
const dayFirst = (en: string, de: string): string => (german() ? de : en);

/** Day and short month: `30 Dec`, or `Dec 30` month first. */
export function formatDayMonth(d: Date): string {
  return format(d, monthFirst() ? 'MMM d' : dayFirst('d MMM', 'd. MMM'), { locale: dfLocale() });
}

/** Day, short month and year: `30 Dec 2026`, or `Dec 30, 2026` month first. */
export function formatDayMonthYearShort(d: Date): string {
  return format(d, monthFirst() ? 'MMM d, yyyy' : dayFirst('d MMM yyyy', 'd. MMM yyyy'), { locale: dfLocale() });
}

/** Short weekday, day and short month: `Wed 30 Dec`, or `Wed, Dec 30` month first. */
export function formatWeekdayDayMonth(d: Date): string {
  return format(d, monthFirst() ? 'EEE, MMM d' : dayFirst('EEE d MMM', 'EEE, d. MMM'), { locale: dfLocale() });
}

/** Full weekday, day and full month: `Wednesday 30 December`, or `Wednesday, December 30`. */
export function formatFullWeekdayDayMonth(d: Date): string {
  return format(d, monthFirst() ? 'EEEE, MMMM d' : dayFirst('EEEE d MMMM', 'EEEE, d. MMMM'), { locale: dfLocale() });
}

/** A Date's local wall clock in the viewer's clock: `19:30` or `7:30 PM`. */
export function formatLocalClock(d: Date): string {
  return formatWallClock(format(d, 'HH:mm'));
}

/** Short weekday and the local wall clock: `Wed 19:30`, or `Wed 7:30 PM`. */
export function formatWeekdayClock(d: Date): string {
  return `${format(d, 'EEE', { locale: dfLocale() })} ${formatLocalClock(d)}`;
}

/** A Date's local numeric date and wall clock: `30/12/2026 19:30`, or `12/30/2026 7:30 PM`. */
export function formatLocalDateTime(d: Date): string {
  return `${formatDateDMY(d)} ${formatLocalClock(d)}`;
}

/** Day and short month of an instant as it falls in `zone`: `9 Dec` (`09 Dec` with `pad`),
 *  or `Dec 9` month first. For stamps that must read the venue's or the viewer's day. */
export function formatDayMonthIn(zone: string, d: Date, pad = false): string {
  return new Intl.DateTimeFormat(intlLocale(i18n.language, getViewerFormat()), {
    timeZone: zone,
    day: pad ? '2-digit' : 'numeric',
    month: 'short',
  }).format(d);
}
