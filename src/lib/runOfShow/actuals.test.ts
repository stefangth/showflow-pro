import { describe, expect, it } from 'vitest';
import type { LiveRow } from './live.ts';
import {
  buildActuals,
  diffTone,
  formatDiff,
  groupRuns,
  runPlannedStartMs,
  type ActualRun,
  type RunLogEntry,
} from './actuals.ts';
import { clockIn, dateKeyIn } from '../timeZones.ts';

const ZONE = 'UTC';
const DATE = '2026-12-19';
const at = (hms: string, date = DATE) => `${date}T${hms}Z`;

const row = (id: string, title: string, seconds: number | null, kind: LiveRow['kind'] = 'item'): LiveRow => ({
  id,
  kind,
  timed: true,
  durationSeconds: seconds,
  title,
});

const SHEET: LiveRow[] = [
  row('walk', 'Walk in music', 900),
  row('welcome', 'Welcome', 120),
  row('s1', 'ACT ONE', null, 'section'),
  row('open', 'Opening number', 510),
  row('mirror', 'The mirror scene', 360),
  row('duet', 'Aerial duet', 270),
  row('act1', 'Act one main block', 2700),
  row('s2', 'INTERVAL', null, 'section'),
  row('interval', 'Interval', 1200),
  row('act2', 'Act two main block', 1800),
  row('finale', 'Finale and bows', 260),
];

const TOOK: [string, number][] = [
  ['walk', 940],
  ['welcome', 130],
  ['open', 495],
  ['mirror', 405],
  ['duet', 260],
  ['act1', 2800],
  ['interval', 1150],
  ['act2', 1740],
  ['finale', 247],
];

function sampleEntries(runId = 'run-1', date = DATE, startMs = Date.parse(at('19:31:05', date))): RunLogEntry[] {
  let t = startMs;
  return TOOK.map(([rowId, took]) => {
    const planned = SHEET.find((r) => r.id === rowId)!.durationSeconds!;
    const e: RunLogEntry = {
      runId,
      rowId,
      title: SHEET.find((r) => r.id === rowId)!.title,
      plannedSeconds: planned,
      startedAt: new Date(t).toISOString(),
      endedAt: new Date(t + took * 1000).toISOString(),
      pausedSeconds: 0,
    };
    t += took * 1000;
    return e;
  });
}

function sampleRun(entries = sampleEntries()): ActualRun {
  const [run] = groupRuns(entries, { showDate: DATE, zone: ZONE });
  return run;
}

const PLANNED_START = Date.parse(at('19:30:00'));
const build = (run: ActualRun, sheetRows = SHEET) =>
  buildActuals({ run, sheetRows, plannedStartMs: PLANNED_START, plannedMinutes: 135 });

describe('diffTone and formatDiff', () => {
  it('maps differences to tones', () => {
    expect(diffTone(0)).toBe('neutral');
    expect(diffTone(10)).toBe('neutral');
    expect(diffTone(11)).toBe('waiting');
    expect(diffTone(600)).toBe('waiting');
    expect(diffTone(-300)).toBe('neutral');
    expect(diffTone(null)).toBe('neutral');
  });
  it('formats differences', () => {
    expect(formatDiff(40)).toEqual({ sign: 'late', text: '0:40' });
    expect(formatDiff(-15)).toEqual({ sign: 'early', text: '0:15' });
    expect(formatDiff(0)).toEqual({ sign: 'on', text: '' });
  });
});

describe('buildActuals on the artboard run', () => {
  const { rows, summary } = build(sampleRun());
  const item = (key: string) => rows.find((r) => r.kind === 'item' && r.key === key);

  it('computes differences, tones and shares', () => {
    expect(item('walk')).toMatchObject({ diffSeconds: 40, tone: 'waiting', played: true, removed: false });
    expect((item('walk') as { lateShare: number }).lateShare).toBeCloseTo(0.267, 2);
    expect(item('act1')).toMatchObject({ diffSeconds: 100, tone: 'waiting' });
    expect((item('act1') as { lateShare: number }).lateShare).toBeCloseTo(0.667, 2);
    expect(item('open')).toMatchObject({ diffSeconds: -15, tone: 'neutral', skipped: false, earlyShare: expect.closeTo(0.1, 5) });
    expect(item('welcome')).toMatchObject({ diffSeconds: 10, tone: 'neutral', earlyShare: 0, lateShare: 0 });
  });

  it('keeps sections in position order', () => {
    expect(rows.map((r) => r.kind === 'section' ? `S:${r.title}` : r.key)).toEqual([
      'walk', 'welcome', 'S:ACT ONE', 'open', 'mirror', 'duet', 'act1', 'S:INTERVAL', 'interval', 'act2', 'finale',
    ]);
  });

  it('accumulates planned starts from planned lengths', () => {
    const clocks = rows
      .filter((r) => r.kind === 'item')
      .slice(0, 6)
      .map((r) => clockIn(ZONE, new Date((r as { plannedStartMs: number }).plannedStartMs)));
    expect(clocks).toEqual(['19:30', '19:45', '19:47', '19:55', '20:01', '20:06']);
  });

  it('summarises', () => {
    expect(summary.startedMs).toBe(Date.parse(at('19:31:05')));
    expect(summary.plannedStartMs).toBe(PLANNED_START);
    expect(summary.endedMs).toBe(Date.parse(at('21:47:12')));
    expect(summary.plannedEndMs).toBe(Date.parse(at('21:45:00')));
    expect(summary.lengthSeconds).toBe(8167);
    expect(summary.plannedLengthSeconds).toBe(8100);
    expect(summary.longest).toEqual({ title: 'Act one main block', seconds: 100 });
    expect(summary.overCount).toBe(3);
    expect(summary.skippedCount).toBe(0);
  });

  it('has no longest when nothing ran long', () => {
    const entries = sampleEntries().map((e) => ({ ...e, endedAt: e.startedAt }));
    const { summary: s } = build(sampleRun(entries));
    expect(s.longest).toBeNull();
  });
});

describe('buildActuals edge cases', () => {

  it('marks a row stepped through in under 10 seconds as skipped, with no bar and no say in the scale', () => {
    const entries = sampleEntries().map((e) =>
      e.rowId === 'finale' ? { ...e, endedAt: new Date(Date.parse(e.startedAt) + 6000).toISOString() } : e,
    );
    const { rows, summary } = build(sampleRun(entries));
    const finale = rows.find((r) => r.kind === 'item' && r.key === 'finale');
    expect(finale).toMatchObject({ skipped: true, tone: 'neutral', actualSeconds: 6, earlyShare: 0, lateShare: 0 });
    // act1 (+100) still sets the scale, not the finale's 254 seconds early.
    const act1 = rows.find((r) => r.kind === 'item' && r.key === 'act1') as { lateShare: number };
    expect(act1.lateShare).toBeCloseTo(0.667, 2);
    expect(summary.skippedCount).toBe(1);
  });

  it('does not call a short planned row skipped', () => {
    const sheet = SHEET.map((r) => (r.id === 'finale' ? { ...r, durationSeconds: 5 } : r));
    const entries = sampleEntries().map((e) =>
      e.rowId === 'finale' ? { ...e, plannedSeconds: 5, endedAt: new Date(Date.parse(e.startedAt) + 6000).toISOString() } : e,
    );
    const { rows } = build(sampleRun(entries), sheet);
    expect(rows.find((r) => r.kind === 'item' && r.key === 'finale')).toMatchObject({ skipped: false });
  });
  it('sums both plays when Back was pressed and keeps the first start', () => {
    const entries = sampleEntries().filter((e) => e.rowId !== 'duet');
    const base = entries[0];
    entries.push(
      { ...base, rowId: 'duet', title: 'Aerial duet', plannedSeconds: 270, startedAt: at('22:00:00'), endedAt: at('22:02:00') },
      { ...base, rowId: 'duet', title: 'Aerial duet', plannedSeconds: 270, startedAt: at('22:05:00'), endedAt: at('22:07:20') },
    );
    const { rows } = build(sampleRun(entries));
    const duet = rows.find((r) => r.kind === 'item' && r.key === 'duet');
    expect(duet).toMatchObject({ actualSeconds: 260, actualStartMs: Date.parse(at('22:00:00')) });
  });

  it('subtracts paused seconds', () => {
    const entries = sampleEntries().map((e) =>
      e.rowId === 'mirror' ? { ...e, endedAt: new Date(Date.parse(e.startedAt) + 360000).toISOString(), pausedSeconds: 120 } : e,
    );
    const { rows } = build(sampleRun(entries));
    expect(rows.find((r) => r.kind === 'item' && r.key === 'mirror')).toMatchObject({ actualSeconds: 240 });
  });

  it('ignores later sheet edits to a played row', () => {
    const run = sampleRun();
    const before = build(run);
    const edited = SHEET.map((r) => (r.id === 'act1' ? { ...r, durationSeconds: 1 } : r));
    const after = buildActuals({ run, sheetRows: edited, plannedStartMs: PLANNED_START, plannedMinutes: 135 });
    const pick = (x: typeof before) => x.rows.find((r) => r.kind === 'item' && r.key === 'act1');
    expect(pick(after)).toMatchObject({ plannedSeconds: 2700, diffSeconds: 100 });
    expect(after.summary).toEqual(before.summary);
  });

  it('marks a never played row', () => {
    const entries = sampleEntries().filter((e) => e.rowId !== 'welcome');
    const { rows } = build(sampleRun(entries));
    expect(rows.find((r) => r.kind === 'item' && r.key === 'welcome')).toMatchObject({
      played: false, actualSeconds: null, diffSeconds: null, actualStartMs: null,
      earlyShare: 0, lateShare: 0, tone: 'neutral', plannedSeconds: 120,
    });
  });

  it('puts removed rows last', () => {
    const entries = sampleEntries();
    entries.push({ ...entries[0], rowId: null, title: 'Gone act', plannedSeconds: 60, startedAt: at('21:48:00'), endedAt: at('21:49:30') });
    const { rows } = build(sampleRun(entries));
    expect(rows[rows.length - 1]).toMatchObject({ kind: 'item', title: 'Gone act', removed: true, played: true, diffSeconds: 30, plannedStartMs: null });
  });

  it('keeps a played row that was later made untimed as removed, and can be the longest overrun', () => {
    const entries = sampleEntries().map((e) =>
      e.rowId === 'act1' ? { ...e, endedAt: new Date(Date.parse(e.startedAt) + 3000000).toISOString() } : e,
    );
    const converted = SHEET.map((r) => (r.id === 'act1' ? { ...r, timed: false } : r));
    const { rows, summary } = build(sampleRun(entries), converted);
    expect(rows.find((r) => r.kind === 'item' && r.key === 'act1')).toBeUndefined();
    expect(rows[rows.length - 1]).toMatchObject({
      kind: 'item', title: 'Act one main block', removed: true, played: true, actualSeconds: 3000, diffSeconds: 300, plannedStartMs: null,
    });
    expect(summary.longest).toEqual({ title: 'Act one main block', seconds: 300 });
  });

  it('shows a row played twice and since converted as one removed line', () => {
    const entries = sampleEntries().filter((e) => e.rowId !== 'duet');
    const base = entries[0];
    entries.push(
      { ...base, rowId: 'duet', title: 'Aerial duet', plannedSeconds: 270, startedAt: at('22:00:00'), endedAt: at('22:02:00') },
      { ...base, rowId: 'duet', title: 'Aerial duet', plannedSeconds: 270, startedAt: at('22:05:00'), endedAt: at('22:07:20') },
    );
    const converted = SHEET.map((r) => (r.id === 'duet' ? { ...r, kind: 'note' as const } : r));
    const { rows } = build(sampleRun(entries), converted);
    const gone = rows.filter((r) => r.kind === 'item' && r.removed);
    expect(gone).toHaveLength(1);
    expect(gone[0]).toMatchObject({ actualSeconds: 260, actualStartMs: Date.parse(at('22:00:00')) });
  });

  it('keeps the summary plan length from the log when no plan length is set', () => {
    const run = sampleRun();
    const unset = (sheetRows: LiveRow[]) =>
      buildActuals({ run, sheetRows, plannedStartMs: PLANNED_START, plannedMinutes: null }).summary;
    const edited = SHEET.map((r) => (r.id === 'act1' ? { ...r, durationSeconds: 1 } : r));
    expect(unset(edited)).toEqual(unset(SHEET));
    expect(unset(SHEET).plannedLengthSeconds).toBe(8120);
    expect(unset(SHEET).plannedEndMs).toBe(PLANNED_START + 8120000);
  });

  it('gives all shares 0 when every difference is 0', () => {
    const entries = sampleEntries().map((e) => ({
      ...e,
      endedAt: new Date(Date.parse(e.startedAt) + e.plannedSeconds * 1000).toISOString(),
    }));
    const { rows } = build(sampleRun(entries));
    for (const r of rows) if (r.kind === 'item') expect([r.earlyShare, r.lateShare]).toEqual([0, 0]);
  });
});

describe('groupRuns', () => {
  it('omits runs with an open entry and sorts newest first', () => {
    const a = sampleEntries('a', DATE, Date.parse(at('19:00:00')));
    const b = sampleEntries('b', DATE, Date.parse(at('21:00:00')));
    const open = sampleEntries('c', DATE, Date.parse(at('23:00:00')));
    open[open.length - 1] = { ...open[open.length - 1], endedAt: null };
    const runs = groupRuns([...a, ...open, ...b], { showDate: DATE, zone: ZONE });
    expect(runs.map((r) => r.runId)).toEqual(['b', 'a']);
  });

  it('treats a show crossing midnight in the venue zone as one show run', () => {
    const zone = 'America/New_York';
    const start = Date.parse('2026-12-20T04:30:00Z'); // 23:30 on the 19th in New York (UTC-5)
    const entries: RunLogEntry[] = [
      { runId: 'x', rowId: 'a', title: 'A', plannedSeconds: 1800, startedAt: new Date(start).toISOString(), endedAt: new Date(start + 1800000).toISOString(), pausedSeconds: 0 },
      { runId: 'x', rowId: 'b', title: 'B', plannedSeconds: 1800, startedAt: new Date(start + 1800000).toISOString(), endedAt: new Date(start + 4200000).toISOString(), pausedSeconds: 0 },
    ];
    const runs = groupRuns(entries, { showDate: DATE, zone });
    expect(runs).toHaveLength(1);
    expect(runs[0].kind).toBe('show');
    expect(clockIn(zone, new Date(runs[0].endedAt))).toBe('00:40');
    const sheet = [row('a', 'A', 1800), row('b', 'B', 1800)];
    const { rows } = buildActuals({ run: runs[0], sheetRows: sheet, plannedStartMs: start, plannedMinutes: null });
    const b = rows[1] as { actualStartMs: number; plannedStartMs: number };
    expect(clockIn(zone, new Date(b.actualStartMs))).toBe('00:00');
    expect(clockIn(zone, new Date(b.plannedStartMs))).toBe('00:00');
    expect(dateKeyIn(zone, new Date(b.plannedStartMs))).toBe('2026-12-20');
    const day = groupRuns(
      entries.map((e) => ({ ...e, runId: 'y', startedAt: new Date(Date.parse(e.startedAt) - 86400000).toISOString(), endedAt: new Date(Date.parse(e.endedAt!) - 86400000).toISOString() })),
      { showDate: DATE, zone },
    );
    expect(day[0].kind).toBe('rehearsal');
  });
});

describe('runPlannedStartMs', () => {
  const sessions = ['15:00', '21:00:00', null];
  const base = { showDate: DATE, zone: ZONE, sessions };

  it('uses the stored planned start for the latest run', () => {
    const run = sampleRun();
    const stored = at('19:30:00');
    expect(runPlannedStartMs(run, { ...base, latest: { runId: 'run-1', plannedStartAt: stored } })).toBe(Date.parse(stored));
  });

  it('picks the nearest session for an older show run', () => {
    const run = sampleRun(sampleEntries('old', DATE, Date.parse(at('20:58:00'))));
    expect(runPlannedStartMs(run, { ...base, latest: { runId: 'other', plannedStartAt: at('10:00:00') } })).toBe(Date.parse(at('21:00:00')));
  });

  it('falls back to the older rules when the latest run has no stored start', () => {
    const run = sampleRun(sampleEntries('run-1', DATE, Date.parse(at('14:50:00'))));
    expect(runPlannedStartMs(run, { ...base, latest: { runId: 'run-1', plannedStartAt: null } })).toBe(Date.parse(at('15:00:00')));
  });

  it('uses its own first start for an older rehearsal', () => {
    const run = sampleRun(sampleEntries('reh', '2026-12-18', Date.parse('2026-12-18T14:02:00Z')));
    expect(run.kind).toBe('rehearsal');
    expect(runPlannedStartMs(run, { ...base, latest: { runId: 'other', plannedStartAt: null } })).toBe(Date.parse('2026-12-18T14:02:00Z'));
  });
});
