import type { BookedArtist } from '@/data/runOfShow';
import { addClock } from './sections';
import type { planDelta } from './timing';
import type { RunOfShowViewRow } from './viewModel';

/**
 * Things in a run of show worth a look before the show: the "N to check" list. Risk is red,
 * waiting is amber (TONES). Editors only, and never while live: the caller decides that.
 */
export type RunOfShowProblem =
  | {
      kind: 'notBooked';
      tone: 'risk';
      rowId: string;
      artistId: string;
      name: string;
      rowTitle: string;
      startClock: string | null;
    }
  | {
      kind: 'overPlan';
      tone: 'waiting';
      /** The last section, or the first row when there is none: where "Go to" lands. */
      rowId: string | null;
      seconds: number;
      endClock: string | null;
      plannedEndClock: string | null;
    }
  | { kind: 'noLength'; tone: 'waiting'; rowId: string; rowTitle: string; startClock: string | null }
  | { kind: 'untitled'; tone: 'waiting'; rowId: string; startClock: string | null }
  | { kind: 'notOnRow'; tone: 'waiting'; artistId: string; name: string };

export type ProblemsInput = {
  rows: readonly RunOfShowViewRow[];
  totalSeconds: number;
  delta: ReturnType<typeof planDelta>;
  anchor: string | null;
  /** Active bookings on the date; null when the viewer cannot read them (no booking checks). */
  booked: readonly Pick<BookedArtist, 'artistId' | 'name'>[] | null;
};

/** The problems in a sheet, risk first, then over plan, then rows in order, then people on no row. */
export function findProblems(input: ProblemsInput): RunOfShowProblem[] {
  const { rows, booked } = input;
  const risk: RunOfShowProblem[] = [];
  const rowProblems: RunOfShowProblem[] = [];
  const linked = new Set<string>();

  for (const row of rows) {
    for (const a of row.artists) linked.add(a.artistId);
    if (row.kind !== 'item') continue;
    if (booked !== null) {
      for (const a of row.artists) {
        if (!a.stillBooked) {
          risk.push({
            kind: 'notBooked',
            tone: 'risk',
            rowId: row.id,
            artistId: a.artistId,
            name: a.name,
            rowTitle: row.title,
            startClock: row.startClock,
          });
        }
      }
    }
    const untitled = row.title.trim() === '';
    if (untitled) rowProblems.push({ kind: 'untitled', tone: 'waiting', rowId: row.id, startClock: row.startClock });
    if (row.timed && row.durationSeconds === 0) {
      rowProblems.push({ kind: 'noLength', tone: 'waiting', rowId: row.id, rowTitle: row.title, startClock: row.startClock });
    }
  }

  const over: RunOfShowProblem[] = [];
  if (input.delta?.state === 'over') {
    const lastSection = [...rows].reverse().find((r) => r.kind === 'section');
    const planned = input.totalSeconds - input.delta.deltaSeconds;
    over.push({
      kind: 'overPlan',
      tone: 'waiting',
      rowId: lastSection?.id ?? rows[0]?.id ?? null,
      seconds: input.delta.deltaSeconds,
      endClock: input.anchor ? addClock(input.anchor, input.totalSeconds) : null,
      plannedEndClock: input.anchor ? addClock(input.anchor, planned) : null,
    });
  }

  const people: RunOfShowProblem[] = [];
  // Only a sheet that links someone uses artist rows; otherwise every booking would be flagged.
  if (booked !== null && linked.size > 0) {
    for (const b of booked) {
      if (!linked.has(b.artistId)) people.push({ kind: 'notOnRow', tone: 'waiting', artistId: b.artistId, name: b.name });
    }
  }

  return [...risk, ...over, ...rowProblems, ...people];
}

/** Row ids with a problem and its tone (risk wins), for the 3px edge on the row. */
export function problemRowTones(problems: readonly RunOfShowProblem[]): Map<string, 'risk' | 'waiting'> {
  const out = new Map<string, 'risk' | 'waiting'>();
  for (const p of problems) {
    if (p.kind === 'overPlan' || p.kind === 'notOnRow') continue;
    if (out.get(p.rowId) !== 'risk') out.set(p.rowId, p.tone);
  }
  return out;
}
