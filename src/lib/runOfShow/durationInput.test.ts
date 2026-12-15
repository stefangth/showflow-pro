import { describe, expect, it } from 'vitest';
import { formatDurationInput, parseDurationInput } from './durationInput';

describe('parseDurationInput', () => {
  it.each([
    ['90', 5400],
    ['1:30', 90],
    ['1:02:03', 3723],
    ['0', 0],
    [' 5 ', 300],
    ['24:00:00', 86400],
  ])('parses %j to %d seconds', (input, expected) => {
    expect(parseDurationInput(input)).toBe(expected);
  });

  it.each(['abc', '-5', '25:00:00', '1:60', '24:00:01', '', '   ', '1:2:3:4', '1:', '1.5', '1:00:60'])(
    'rejects %j',
    (input) => {
      expect(parseDurationInput(input)).toBeNull();
    },
  );
});

describe('formatDurationInput', () => {
  it('round-trips through parseDurationInput', () => {
    for (const s of [0, 59, 90, 3600, 3723, 86400]) {
      expect(parseDurationInput(formatDurationInput(s))).toBe(s);
    }
  });
});
