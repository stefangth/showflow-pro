import { formatWallClock } from '@/lib/dates';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import { formatDuration } from '@/lib/runOfShow/timing';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { cn } from '@/lib/utils';
import { foldArtists } from './foldArtists';
import { followRowProps, type FollowRowProps } from './followTiming';

type CardsProps = {
  view: { rows: RunOfShowViewRow[] };
  /** The visible columns in display order: a hidden Time, Length or artists column stays off the cards. */
  columns: DisplayColumn[];
  /** Live marks: done cards muted, the current card washed and outlined. */
  follow?: FollowRowProps;
  rowRef?: (id: string) => (el: HTMLElement | null) => void;
  /** The viewer's own rows, tagged You. */
  mineIds?: ReadonlySet<string>;
  /** The viewer's artist id, named You first in the artists line. */
  myArtistId?: string | null;
  /** The sheet's notes column (Show while calling), shown without its label. */
  notesKey?: string | null;
};

/** The solid You tag on the viewer's own rows and in the phone band. */
export function YouTag() {
  const { t } = useTranslation('runOfShow');
  return (
    <Badge variant="default" className="shrink-0 hover:bg-primary">
      {t('follow.you')}
    </Badge>
  );
}

/**
 * The run of show as cards, for a booked artist on a phone (UX audit item 5, built as mocked):
 * sections as eyebrows, each item a card with its start, title and a You tag on the viewer's
 * rows, then its length and artists on one line (the viewer first, the rest folded to +N), then
 * the cells of the other columns. Notes rows stay plain lines between the cards.
 */
export function FollowCards({ view, columns, follow, rowRef, mineIds, myArtistId = null, notesKey = null }: CardsProps) {
  const { t } = useTranslation('runOfShow');
  const has = (kind: DisplayColumn['kind']) => columns.some((c) => c.kind === kind);
  const showTime = has('time');
  const showLength = has('duration');
  const showArtists = has('artists');
  const cells = columns.filter((c) => c.kind === 'cell');

  return (
    <ul role="list" className="m-0 flex list-none flex-col gap-2 p-0 text-control">
      {view.rows.map((row) => {
        if (row.kind === 'section') {
          return (
            <li key={row.id} ref={rowRef?.(row.id)} className="px-0.5 pt-2">
              <Eyebrow>{row.title}</Eyebrow>
            </li>
          );
        }
        if (row.kind === 'note') {
          return (
            <li key={row.id} ref={rowRef?.(row.id)} className="px-0.5 text-muted-foreground">
              {row.title}
            </li>
          );
        }
        const status = follow?.statuses.get(row.id);
        const mark = status === 'done' || status === 'current' ? status : undefined;
        const mine = mineIds?.has(row.id) ?? false;
        const folded = showArtists ? foldArtists(row.artists, myArtistId, t('follow.you')) : { names: [], more: 0 };
        const hasArtists = folded.names.length > 0 || folded.more > 0;
        const length = showLength && row.durationSeconds !== null ? row.durationSeconds : null;
        const lines = cells
          .map((c) => ({ col: c, value: row.cells[c.key] ?? '' }))
          .filter((l) => l.value !== '');
        return (
          <li
            key={row.id}
            ref={rowRef?.(row.id)}
            data-live={mark}
            data-mine={mine || undefined}
            aria-current={mark === 'current' ? 'step' : undefined}
            className={cn(
              'flex flex-col gap-1.5 rounded-card border px-3.5 py-3',
              mark === 'current'
                ? 'border-accent-500 bg-accent-tint ring-1 ring-accent-500'
                : 'border-border bg-card',
              mark === 'done' ? 'text-muted-foreground' : 'text-foreground',
            )}
          >
            <div className="flex items-baseline gap-2.5">
              {showTime && (
                <Metric size="body" className={cn('w-11 shrink-0 font-semibold', !row.timed && 'text-muted-foreground')}>
                  {row.startClock !== null ? formatWallClock(row.startClock) : formatDuration(row.offsetSeconds)}
                </Metric>
              )}
              <span className="min-w-0 flex-1 font-semibold">{row.title}</span>
              {!row.timed && <StatusPill tone="neutral">{t('grid.notTimed')}</StatusPill>}
              {mine && <YouTag />}
            </div>
            {(length !== null || hasArtists || lines.length > 0) && (
              <div
                className={cn(
                  'grid gap-x-2.5 gap-y-0.5',
                  showTime ? 'grid-cols-[2.75rem_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]',
                )}
              >
                {showTime && (
                  <span className="col-start-1 row-start-1 text-muted-foreground">
                    {length !== null && (
                      <Metric size="body" className={cn(!row.timed && 'line-through')}>
                        {formatDuration(length)}
                      </Metric>
                    )}
                  </span>
                )}
                {(hasArtists || (!showTime && length !== null)) && (
                  <span className={cn('min-w-0 truncate text-muted-foreground', showTime && 'col-start-2')}>
                    {!showTime && length !== null && (
                      <Metric size="body" className={cn('mr-2.5', !row.timed && 'line-through')}>
                        {formatDuration(length)}
                      </Metric>
                    )}
                    {folded.names.join(', ')}
                    {folded.more > 0 && (
                      <>
                        {' '}
                        <Metric size="body">+{folded.more}</Metric>
                      </>
                    )}
                  </span>
                )}
                {lines.map(({ col, value }) => (
                  <p key={col.key} className={cn('m-0 whitespace-pre-wrap', showTime && 'col-start-2')}>
                    {col.key === notesKey ? value : t('follow.cardCell', { label: col.label, value })}
                  </p>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The cards with their live marks, ticking once a second on their own. */
export function FollowCardRows({
  live,
  liveRows,
  offsetMs,
  ...rest
}: Omit<CardsProps, 'follow'> & { live: RunOfShowLiveState; liveRows: LiveRow[]; offsetMs: number }) {
  const nowMs = useServerNow(offsetMs, 1000);
  return <FollowCards {...rest} follow={followRowProps(live, liveRows, nowMs)} />;
}
