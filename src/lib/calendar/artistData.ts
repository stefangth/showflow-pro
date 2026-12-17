import type { ArtistDateEntry, ArtistStatus, MonthGridCell, MonthGridChip } from './types';
import type { EligibleDate } from '@/hooks/useArtistEligibleDates';
import { isPastDate, parseDateOnly, toDateKey } from '@/lib/dates';
import { monthMatrix } from './period';
import { sessionLabel } from './time';
import { ARTIST_TONES } from './tone';

/** The booking-status values that flow straight through to `ArtistStatus` —
 *  the DB `booking_status` enum's non-cancelled states (see the booking
 *  workflow rules: suggested → soft_booked → confirmed). */
const BOOKING_STATUSES: ReadonlySet<string> = new Set(['confirmed', 'soft_booked', 'suggested']);

/** The per-date booking facts the artist calendar needs: the active booking's
 *  id + status, plus its `offer_expires_at` (null until the offer clock
 *  starts). */
export interface ArtistBookingStatus {
  bookingId: string;
  status: string;
  offerExpiresAt?: string | null;
}

function resolveMyStatus(
  dateId: string,
  dateKey: string,
  statusByDateId: Map<string, ArtistBookingStatus>,
  blockedKeys: Set<string>,
): { status: ArtistStatus; bookingId: string | null; offerExpiresAt: string | null } {
  const booking = statusByDateId.get(dateId);
  if (booking && BOOKING_STATUSES.has(booking.status)) {
    return { status: booking.status as ArtistStatus, bookingId: booking.bookingId, offerExpiresAt: booking.offerExpiresAt ?? null };
  }
  if (blockedKeys.has(dateKey)) {
    return { status: 'blocked', bookingId: null, offerExpiresAt: null };
  }
  return { status: 'unanswered', bookingId: null, offerExpiresAt: null };
}

export function toArtistEntries(
  eligible: EligibleDate[],
  statusByDateId: Map<string, ArtistBookingStatus>,
  blockedKeys: Set<string>,
  hireOrderByDateId: Map<string, string>,
): ArtistDateEntry[] {
  return eligible.map((ed) => {
    const { status, bookingId, offerExpiresAt } = resolveMyStatus(ed.id, ed.date, statusByDateId, blockedKeys);
    return {
      id: ed.id,
      date: parseDateOnly(ed.date),
      bookingId,
      program: ed.show.program ?? '',
      subProgram: ed.show.sub_program,
      venue: ed.venue,
      city: ed.city ?? null,
      session1: ed.session_1,
      myStatus: status,
      hireOrderId: hireOrderByDateId.get(ed.id) ?? null,
      offerExpiresAt,
    };
  });
}

const RUN_OF_SHOW_STATUSES: ReadonlySet<ArtistStatus> = new Set<ArtistStatus>(['confirmed', 'soft_booked']);

/** Marks the booked entries whose date has a run of show the artist may open.
 *  `onAtByDateId` maps a show date id to the artist's first clock time on its
 *  sheet (null when they are on no timed row); only dates with a sheet are keys
 *  (see `useMyRunOfShowDates`). Offers and other statuses stay unmarked. */
export function withRunOfShow(
  entries: ArtistDateEntry[],
  onAtByDateId: ReadonlyMap<string, string | null>,
): ArtistDateEntry[] {
  return entries.map((e) =>
    RUN_OF_SHOW_STATUSES.has(e.myStatus) && onAtByDateId.has(e.id)
      ? { ...e, runOfShow: { onAt: onAtByDateId.get(e.id) ?? null } }
      : e,
  );
}

/** Status-only cell flag: 'answer' (accent) nudges toward a pending offer,
 *  'blocked' (destructive) surfaces a self-declared block. Any other status
 *  gets no flag. When a day somehow carries multiple entries, a suggested
 *  offer takes priority over a blocked date. */
function artistFlag(dayEntries: ArtistDateEntry[]): MonthGridCell['flag'] {
  if (dayEntries.some((e) => e.myStatus === 'suggested')) {
    return { text: 'answer', tone: 'accent' };
  }
  if (dayEntries.some((e) => e.myStatus === 'blocked')) {
    return { text: 'blocked', tone: 'destructive' };
  }
  return undefined;
}

function chipFor(entry: ArtistDateEntry): MonthGridChip {
  return {
    title: entry.program,
    time: sessionLabel(entry.session1) || undefined,
    tone: ARTIST_TONES[entry.myStatus].tone,
    // Artist cells are status-only — no fill meter.
  };
}

export function monthCellsArtist(
  entries: ArtistDateEntry[],
  anchor: Date,
  selectedKey: string,
  today: Date,
): MonthGridCell[] {
  const byKey = new Map<string, ArtistDateEntry[]>();
  for (const e of entries) {
    const key = toDateKey(e.date);
    const list = byKey.get(key) ?? [];
    list.push(e);
    byKey.set(key, list);
  }

  return monthMatrix(anchor).map((day) => {
    if (!day) {
      return { day: null, dayNum: null, isToday: false, isPast: false, isSelected: false, inRange: false, chips: [], moreCount: 0 };
    }
    const key = toDateKey(day);
    const dayEntries = byKey.get(key) ?? [];
    return {
      day,
      dayNum: day.getDate(),
      isToday: key === toDateKey(today),
      isPast: isPastDate(day, today),
      isSelected: key === selectedKey,
      inRange: false,
      flag: artistFlag(dayEntries),
      chips: dayEntries.map(chipFor),
      moreCount: Math.max(0, dayEntries.length - 2),
    };
  });
}
