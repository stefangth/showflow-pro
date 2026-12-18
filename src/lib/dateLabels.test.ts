import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { setViewerFormat } from './dates';
import {
  formatDayMonth,
  formatDayMonthYearShort,
  formatFullWeekdayDayMonth,
  formatLocalClock,
  formatLocalDateTime,
  formatWeekdayClock,
  formatWeekdayDayMonth,
} from './dateLabels';

// Wednesday 30 December 2026, 19:05 local.
const d = new Date(2026, 11, 30, 19, 5);

describe('dateLabels', () => {
  afterEach(() => setViewerFormat(null));

  it('writes day first by default', () => {
    expect(formatDayMonth(d)).toBe('30 Dec');
    expect(formatDayMonthYearShort(d)).toBe('30 Dec 2026');
    expect(formatWeekdayDayMonth(d)).toBe('Wed 30 Dec');
    expect(formatFullWeekdayDayMonth(d)).toBe('Wednesday 30 December');
    expect(formatLocalClock(d)).toBe('19:05');
    expect(formatWeekdayClock(d)).toBe('Wed 19:05');
    expect(formatLocalDateTime(d)).toBe('30/12/2026 19:05');
  });

  it('writes month first with a 12 hour clock', () => {
    setViewerFormat({ dateOrder: 'mdy', clock: 'h12' });
    expect(formatDayMonth(d)).toBe('Dec 30');
    expect(formatDayMonthYearShort(d)).toBe('Dec 30, 2026');
    expect(formatWeekdayDayMonth(d)).toBe('Wed, Dec 30');
    expect(formatFullWeekdayDayMonth(d)).toBe('Wednesday, December 30');
    expect(formatLocalClock(d)).toBe('7:05 PM');
    expect(formatWeekdayClock(d)).toBe('Wed 7:05 PM');
    expect(formatLocalDateTime(d)).toBe('12/30/2026 7:05 PM');
  });

  it('keeps the written day first for year first', () => {
    setViewerFormat({ dateOrder: 'ymd', clock: 'h23' });
    expect(formatDayMonth(d)).toBe('30 Dec');
    expect(formatLocalDateTime(d)).toBe('2026-12-30 19:05');
  });

  it('writes German day first dates with the dot after the day', async () => {
    await i18n.changeLanguage('de');
    try {
      expect(formatDayMonth(d)).toBe('30. Dez.');
      expect(formatDayMonthYearShort(d)).toBe('30. Dez. 2026');
      expect(formatWeekdayDayMonth(d)).toBe('Mi., 30. Dez.');
      expect(formatFullWeekdayDayMonth(d)).toBe('Mittwoch, 30. Dezember');
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
