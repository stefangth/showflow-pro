import { describe, it, expect, beforeEach } from 'vitest';
import i18n from '@/i18n';
import type { ActualRun } from '@/lib/runOfShow/actuals';
import { runWhenLabels } from './runWhen';

const run = (runId: string, startedAt: string, kind: ActualRun['kind'] = 'rehearsal'): ActualRun => ({
  runId,
  kind,
  startedAt,
  endedAt: null,
  entries: [],
});

describe('runWhenLabels', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('gives each run its day and minute', () => {
    expect(runWhenLabels([run('a', '2026-12-17T15:10:05Z'), run('b', '2026-12-17T18:30:00Z')], 'Europe/Berlin')).toEqual([
      'Thu 17 Dec, 16:10',
      'Thu 17 Dec, 19:30',
    ]);
  });

  it('adds seconds when two runs of the same kind started in the same minute', () => {
    expect(
      runWhenLabels(
        [run('a', '2026-12-17T15:10:05Z'), run('b', '2026-12-17T15:10:42Z'), run('c', '2026-12-17T15:10:50Z', 'show')],
        'Europe/Berlin',
      ),
    ).toEqual(['Thu 17 Dec, 16:10:05', 'Thu 17 Dec, 16:10:42', 'Thu 17 Dec, 16:10']);
  });
});
