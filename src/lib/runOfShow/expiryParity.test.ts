import { describe, it, expect } from 'vitest';
import { defaultShareExpiryDay } from './publicView';
import { SHARE_EXPIRY_OPTIONS } from './settings';
// The edge rule (run-of-show-ops answers link_create without a day with it). Both runtimes
// keep their own copy, so this test holds them to the same answers.
import { defaultExpiryDay } from '../../../supabase/functions/run-of-show-ops/expiry.ts';

const NOWS = [
  new Date('2026-12-16T12:00:00Z'),
  new Date('2026-12-16T23:30:00Z'), // already the 17th in Berlin
  new Date('2026-03-29T00:30:00Z'), // the night summer time starts
  new Date('2026-10-25T00:30:00Z'), // the night summer time ends
];
const OFFSETS = [-30, -8, -7, -2, -1, 0, 1, 2, 6, 7, 89, 90, 91, 120];

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

describe('share link default expiry: app and edge agree', () => {
  for (const zone of ['Europe/Berlin', 'Europe/London', 'America/New_York']) {
    for (const now of NOWS) {
      for (const option of SHARE_EXPIRY_OPTIONS) {
        it(`${option} at ${now.toISOString()} in ${zone}`, () => {
          const today = now.toISOString().slice(0, 10);
          for (const offset of OFFSETS) {
            const showDate = addDays(today, offset);
            expect(defaultShareExpiryDay(showDate, now, zone, option)).toBe(defaultExpiryDay(showDate, now, option, zone));
          }
        });
      }
    }
  }
});
