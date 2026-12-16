import { describe, it, expect } from 'vitest';
import { runOfShowAction, runOfShowKindFor, runOfShowStatus, summariesById } from './runOfShowAction';

const summary = (rowCount: number, totalSeconds = 0) => ({ showDateId: 'd1', rowCount, totalSeconds, untimedCount: 0 });

describe('runOfShowAction', () => {
  it('offers Create to an editor when the date has no sheet', () => {
    expect(runOfShowAction(undefined, true)).toBe('create');
  });
  it('offers Create to an editor when the sheet has zero rows', () => {
    expect(runOfShowAction(summary(0), true)).toBe('create');
  });
  it('offers Edit to an editor once rows exist', () => {
    expect(runOfShowAction(summary(3), true)).toBe('edit');
  });
  it('offers View to a reader once rows exist', () => {
    expect(runOfShowAction(summary(3), false)).toBe('view');
  });
  it('offers nothing to a reader before rows exist', () => {
    expect(runOfShowAction(undefined, false)).toBeNull();
    expect(runOfShowAction(summary(0), false)).toBeNull();
  });
});

describe('runOfShowStatus', () => {
  it('is not started with no sheet or no rows', () => {
    expect(runOfShowStatus(undefined, 60)).toEqual({ kind: 'notStarted' });
    expect(runOfShowStatus(summary(0), 60)).toEqual({ kind: 'notStarted' });
  });
  it('carries rows and total, and no plan without a planned length', () => {
    expect(runOfShowStatus(summary(14, 6120), null)).toEqual({ kind: 'rows', rowCount: 14, totalSeconds: 6120, plan: null });
    expect(runOfShowStatus(summary(14, 6120), undefined)).toEqual({ kind: 'rows', rowCount: 14, totalSeconds: 6120, plan: null });
  });
  it('compares the total with the planned length', () => {
    expect(runOfShowStatus(summary(2, 3600), 60)).toMatchObject({ plan: { state: 'on', deltaSeconds: 0 } });
    expect(runOfShowStatus(summary(2, 3780), 60)).toMatchObject({ plan: { state: 'over', deltaSeconds: 180 } });
    expect(runOfShowStatus(summary(2, 3420), 60)).toMatchObject({ plan: { state: 'under', deltaSeconds: -180 } });
  });
});

describe('summariesById', () => {
  it('indexes summaries by date id', () => {
    const map = summariesById([summary(2), { ...summary(5), showDateId: 'd2' }]);
    expect(map.get('d2')?.rowCount).toBe(5);
    expect(map.size).toBe(2);
  });
});

describe('runOfShowKindFor', () => {
  it('looks the date up in the context', () => {
    const ctx = { summaries: summariesById([summary(2)]), canEdit: false, onOpen: () => {} };
    expect(runOfShowKindFor(ctx, 'd1')).toBe('view');
    expect(runOfShowKindFor(ctx, 'other')).toBeNull();
  });
});
