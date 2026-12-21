import { afterEach, describe, expect, it } from 'vitest';
import type { RunOfShowViewRow } from './viewModel';
import { focusStorageKey, initials, linkedPeople, personSummary, readFocus, writeFocus } from './personFocus';

const row = (over: Partial<RunOfShowViewRow>): RunOfShowViewRow => ({
  id: 'r',
  kind: 'item',
  title: 'Row',
  durationSeconds: 300,
  startClock: '19:30',
  offsetSeconds: 0,
  timed: true,
  cells: {},
  artists: [],
  ...over,
});
const marcus = { artistId: 'm', name: 'Marcus Bell', stillBooked: true };
const jordan = { artistId: 'j', name: 'Jordan Reyes', stillBooked: true };
const hidden = { artistId: 'h', name: '', stillBooked: true };

const ROWS: RunOfShowViewRow[] = [
  row({ id: 's', kind: 'section', title: 'Intros', artists: [jordan] }),
  row({ id: 'a', startClock: '19:53', offsetSeconds: 1380, durationSeconds: 120, artists: [marcus, hidden] }),
  row({ id: 'n', kind: 'note', title: 'Timeouts' }),
  row({ id: 'b', startClock: '20:35', offsetSeconds: 3900, durationSeconds: 900, artists: [jordan, marcus] }),
  row({ id: 'c', startClock: '20:50', offsetSeconds: 4800, durationSeconds: 600, timed: false, artists: [marcus] }),
];

describe('linkedPeople', () => {
  it('lists each named person on an item row once, in running order', () => {
    expect(linkedPeople(ROWS)).toEqual([
      { artistId: 'm', name: 'Marcus Bell' },
      { artistId: 'j', name: 'Jordan Reyes' },
    ]);
  });
});

describe('personSummary', () => {
  it('counts their rows, their first start and their timed stage time', () => {
    const s = personSummary(ROWS, 'm');
    expect([...s.rowIds]).toEqual(['a', 'b', 'c']);
    expect(s.count).toBe(3);
    expect(s.firstClock).toBe('19:53');
    expect(s.firstOffset).toBe(1380);
    expect(s.seconds).toBe(1020);
  });

  it('is empty for someone on no row', () => {
    const s = personSummary(ROWS, 'nobody');
    expect(s.count).toBe(0);
    expect(s.firstClock).toBeNull();
    expect(s.firstOffset).toBeNull();
  });
});

describe('focus storage', () => {
  afterEach(() => window.localStorage.clear());

  it('remembers the pick per viewer and per sheet', () => {
    writeFocus(focusStorageKey('u1', 's1'), 'm');
    expect(readFocus(focusStorageKey('u1', 's1'))).toBe('m');
    expect(readFocus(focusStorageKey('u2', 's1'))).toBeNull();
    expect(readFocus(focusStorageKey('u1', 's2'))).toBeNull();
  });

  it('stores Everyone as a pick of its own', () => {
    writeFocus(focusStorageKey('u1', 's1'), null);
    expect(readFocus(focusStorageKey('u1', 's1'))).toBe('');
  });
});

describe('initials', () => {
  it('takes the first letters of up to two words', () => {
    expect(initials('Marcus Bell')).toBe('MB');
    expect(initials('ada lovelace king')).toBe('AL');
    expect(initials('Cher')).toBe('C');
  });
});
