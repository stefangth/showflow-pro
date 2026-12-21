import { Fragment, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StickyNote } from 'lucide-react';
import { RunOfShowArtistChips } from './RunOfShowArtistChips';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES } from '@/components/ui/tones';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import { formatDuration } from '@/lib/runOfShow/timing';
import { formatWallClock } from '@/lib/dates';
import { notTimedHostKey, type RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { cn } from '@/lib/utils';
import { pinnedLefts } from '@/lib/runOfShow/pinnedColumns';
import { longestItemSeconds, sectionSpans, type SectionSpan } from '@/lib/runOfShow/sections';
import { PIN_CELL, PIN_EDGE, spineTone } from './gridLayout';
import { MARK, WithMetric } from './live/WithMetric';
import type { FollowRowProps } from './follow/followTiming';

export type { FollowRowProps };

type Props = {
  view: { rows: RunOfShowViewRow[] };
  /**
   * The visible columns in display order with their labels (resolveColumns, or the share
   * page's snapshot columns). The compact date tab passes the built-ins only.
   */
  columns: DisplayColumn[];
  /** Apply each column's saved width (the public page, where the table scrolls sideways). */
  useColumnWidths?: boolean;
  /**
   * Follow view marks: done rows muted on a well tint with their planned length (never an
   * actual time, Decision 4). The current row is filled by its progress with its countdown as
   * the length, or with `currentStyle: 'highlight'` tinted full width with its planned length.
   */
  follow?: FollowRowProps;
  /** Hands each row's element to the caller (useFollowScroll). */
  rowRef?: (id: string) => (el: HTMLElement | null) => void;
  /** Hide the column header row from view (kept for screen readers): the follow tab window. */
  hideHeader?: boolean;
  /** Editors: rows with something to check, marked with a 3px edge (red risk, amber waiting). */
  problemTones?: ReadonlyMap<string, 'risk' | 'waiting'>;
  /** The viewer's own rows (a booked artist): marked with an accent edge on the left. */
  mineIds?: ReadonlySet<string>;
  /**
   * One person in focus (the date tab): their rows tinted and their chip filled, every other
   * item and note faded. Null or absent shows everyone alike.
   */
  focus?: { artistId: string; rowIds: ReadonlySet<string> } | null;
  /** The viewer's own artist id: their chip says You. */
  youArtistId?: string | null;
};

/** Where a section header sits in its sheet: its block and the block's index for the swatch. */
type SectionInfo = { span: SectionSpan; index: number };

type FollowMark = 'done' | 'current' | undefined;

/** The row's follow mark: only done and current change how a row looks. */
function followMark(follow: FollowRowProps | undefined, id: string): FollowMark {
  const status = follow?.statuses.get(id);
  return status === 'done' || status === 'current' ? status : undefined;
}

/** How the current row looks: the full-width highlight, or the progress fill with its countdown. */
function currentLook(follow: FollowRowProps | undefined, mark: FollowMark): { highlight: boolean; countdown: number | null } {
  if (mark !== 'current' || !follow) return { highlight: false, countdown: null };
  if (follow.currentStyle === 'highlight') return { highlight: true, countdown: null };
  return { highlight: false, countdown: follow.currentRemaining };
}

/** The current row's countdown, or +m:ss in the risk tone once over time. */
function Countdown({ seconds }: { seconds: number }) {
  const over = seconds < 0;
  return (
    <Metric size="body" className={cn('font-semibold', over && TONES.risk.fg)}>
      {over ? `+${formatDuration(-seconds)}` : formatDuration(seconds)}
    </Metric>
  );
}

/** The current row's progress, behind its content (the row isolates its own stacking). */
function FollowFill({ progress }: { progress: number }) {
  return (
    <span
      aria-hidden="true"
      data-follow-fill=""
      className="pointer-events-none absolute inset-y-0 left-0 -z-10 bg-accent-tint"
      style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }}
    />
  );
}

/** "Not timed" under a cell of an item left out of timing. */
function NotTimedPill() {
  const { t } = useTranslation('runOfShow');
  return (
    <div className="pt-1">
      <StatusPill tone="neutral">{t('grid.notTimed')}</StatusPill>
    </div>
  );
}

/** The start time: the clock time with an anchor, else the offset. Dimmed when left out of timing. */
function StartValue({ row, large = false }: { row: RunOfShowViewRow; large?: boolean }) {
  return (
    <Metric size="body" className={cn(large && 'text-body', !row.timed && 'text-muted-foreground')}>
      {row.startClock !== null ? formatWallClock(row.startClock) : formatDuration(row.offsetSeconds)}
    </Metric>
  );
}

/** The length, struck through when left out of timing. Nothing without a length. */
function LengthValue({ row, longest = 0 }: { row: RunOfShowViewRow; longest?: number }) {
  if (row.durationSeconds === null) return null;
  const value = (
    <Metric size="body" className={cn(!row.timed && 'text-muted-foreground line-through')}>
      {formatDuration(row.durationSeconds)}
    </Metric>
  );
  if (longest <= 0 || !row.timed) return value;
  return (
    <span className="flex flex-col gap-1">
      {value}
      <LengthBar share={row.durationSeconds / longest} />
    </span>
  );
}

/** A thin bar under a length, scaled to the sheet's longest item, so long rows read at a glance. */
function LengthBar({ share }: { share: number }) {
  const width = Math.round(Math.min(1, Math.max(0.06, share)) * 100);
  return (
    <span aria-hidden="true" data-length-bar="" className="block h-[3px] w-16 overflow-hidden rounded-pill bg-well-tint">
      <span className="block h-full bg-accent-300" style={{ width: `${width}%` }} />
    </span>
  );
}

type ValueOptions = { longest?: number; large?: boolean; focusId?: string | null; youId?: string | null };

/** One item row's value in one column, or null when it has none. */
function columnValue(
  row: RunOfShowViewRow,
  col: DisplayColumn,
  countdown: number | null = null,
  opts: ValueOptions = {},
): ReactNode {
  switch (col.kind) {
    case 'time':
      return <StartValue row={row} large={opts.large} />;
    case 'duration':
      return countdown !== null ? <Countdown seconds={countdown} /> : <LengthValue row={row} longest={opts.longest} />;
    case 'title':
      return row.title === '' ? null : row.title;
    case 'artists':
      return row.artists.length === 0 ? null : (
        <RunOfShowArtistChips artists={row.artists} focusId={opts.focusId} youId={opts.youId} />
      );
    case 'cell': {
      const value = row.cells[col.key] ?? '';
      return value === '' ? null : value;
    }
  }
}

/**
 * The left offset of each pinned header cell: the measured widths of the pinned cells before it,
 * since a table spreads spare width over its columns and the saved widths are only a floor.
 * Re-measured on every render and resize.
 */
function usePinnedLefts(count: number) {
  const cells = useRef<(HTMLElement | null)[]>([]);
  const [values, setValues] = useState<number[]>([]);
  const measure = useCallback(() => {
    let left = 0;
    const next = cells.current.slice(0, count).map((el) => {
      const at = left;
      left += el?.offsetWidth ?? 0;
      return at;
    });
    setValues((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
  }, [count]);
  // Every render: a column shown, hidden or renamed moves the offsets.
  useLayoutEffect(() => measure());
  useLayoutEffect(() => {
    const table = cells.current[0]?.closest('table');
    if (!table || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(table);
    return () => ro.disconnect();
  }, [measure]);
  return { values, ref: (i: number) => (el: HTMLElement | null) => { cells.current[i] = el; } };
}

/** "19:30 to 19:48 · 18:00", or the length alone without clock times. Nothing for an empty block. */
function SectionSpanText({ span }: { span: SectionSpan }) {
  const { t } = useTranslation('runOfShow');
  if (span.seconds === 0) return null;
  const duration = formatDuration(span.seconds);
  if (span.startClock === null || span.endClock === null) return <Metric size="body">{duration}</Metric>;
  return (
    <WithMetric
      text={t('read.sectionSpan', { start: MARK, end: MARK, duration: MARK })}
      value={[formatWallClock(span.startClock), formatWallClock(span.endClock), duration]}
    />
  );
}

/** "2 rows" or "3 rows, 1 note". */
function SectionCount({ span }: { span: SectionSpan }) {
  const { t } = useTranslation('runOfShow');
  const rows = t('read.rows', { count: span.itemCount, n: MARK });
  if (span.noteCount === 0) return <WithMetric text={rows} value={span.itemCount} className="text-caption" />;
  const text = t('read.rowsAndNotes', { rows, notes: t('read.notes', { count: span.noteCount, n: MARK }) });
  return <WithMetric text={text} value={[span.itemCount, span.noteCount]} className="text-caption" />;
}

/** A section or note band's text: kept in view while the table scrolls sideways. */
function BandText({ pinned, children }: { pinned: boolean; children: ReactNode }) {
  return pinned ? <span className="md:sticky md:left-4 md:inline-block">{children}</span> : <>{children}</>;
}

/**
 * Read-only run of show table, in the sheet's column order and labels, so the read-only mode,
 * the date tab, the share page and the editor match. Sections and notes are full-width bands
 * whatever columns are shown. Clock times when the sheet has an anchor, otherwise offsets from
 * the start. An item left out of timing keeps A0's look: clock and length dimmed, the length
 * struck through, plus a pill under the length (or the next column in line when Length is hidden).
 */
export function RunOfShowReadTable({
  view,
  columns,
  useColumnWidths = false,
  follow,
  rowRef,
  hideHeader = false,
  mineIds,
  focus = null,
  youArtistId = null,
  problemTones,
}: Props) {
  const span = Math.max(1, columns.length);
  // The header-less tab window is a slice of the sheet: spans and length bars need the whole
  // sheet, so it keeps the plain bands and weights it has always had.
  const scan = !hideHeader;
  const sections = useMemo(() => {
    const map = new Map<string, SectionInfo>();
    if (!scan) return map;
    sectionSpans(view.rows).forEach((s, index) => {
      if (s.id !== null) map.set(s.id, { span: s, index });
    });
    return map;
  }, [scan, view.rows]);
  const longest = useMemo(() => (scan ? longestItemSeconds(view.rows) : 0), [scan, view.rows]);
  const titleIndex = columns.findIndex((c) => c.kind === 'title');
  const valueOpts: ValueOptions = { longest, large: scan, focusId: focus?.artistId ?? null, youId: youArtistId };
  const markerKey = notTimedHostKey(columns);
  // Time and Title stay put while the table scrolls sideways (not in the header-less tab window).
  const pinnedKeys = hideHeader ? [] : [...pinnedLefts(columns, 0).keys()];
  const pinnedEdge = pinnedKeys[pinnedKeys.length - 1] ?? null;
  const lefts = usePinnedLefts(pinnedKeys.length);
  const pin = (key: string) => {
    const i = pinnedKeys.indexOf(key);
    return i < 0
      ? null
      : { className: cn(PIN_CELL, key === pinnedEdge && PIN_EDGE), style: { left: lefts.values[i] ?? 0 } };
  };
  // The current row's countdown fill sits in the first cell that is not pinned: a pinned cell
  // is positioned, so a fill inside it would only span that cell.
  const fillIndex = Math.max(0, columns.findIndex((c) => !pinnedKeys.includes(c.key)));

  return (
    <Table>
      <TableHeader className={cn(hideHeader && 'sr-only')}>
        <TableRow className="bg-well-tint pin-wash-well hover:bg-well-tint">
          {columns.map((c) => {
            const p = pin(c.key);
            return (
              <TableHead
                key={c.key}
                ref={p ? lefts.ref(pinnedKeys.indexOf(c.key)) : undefined}
                data-pinned={p ? 'true' : undefined}
                className={p?.className}
                style={{ ...(useColumnWidths ? { width: c.width, minWidth: c.width } : {}), ...p?.style }}
              >
                {c.label}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.rows.map((row) => {
          if (row.kind === 'section') {
            const info = sections.get(row.id);
            if (!info) {
              return (
                <TableRow key={row.id} ref={rowRef?.(row.id)} data-section-id={row.id} className="bg-well-tint pin-wash-well">
                  <TableCell colSpan={span} className="font-semibold text-foreground">
                    <BandText pinned={pinnedKeys.length > 0}>{row.title}</BandText>
                  </TableCell>
                </TableRow>
              );
            }
            return (
              <TableRow
                key={row.id}
                ref={rowRef?.(row.id)}
                data-section-id={row.id}
                className="scroll-mt-12 border-t border-border bg-well-tint pin-wash-well hover:bg-well-tint"
              >
                <TableCell colSpan={span}>
                  <div className="flex items-center gap-4">
                    <BandText pinned={pinnedKeys.length > 0}>
                      <span className="flex items-baseline gap-2.5">
                        <span aria-hidden="true" className={cn('size-2 shrink-0 self-center rounded-chip', spineTone(info.index))} />
                        <span className="text-body font-semibold text-foreground">{row.title}</span>
                        <span data-section-span="" className="text-muted-foreground">
                          <SectionSpanText span={info.span} />
                        </span>
                      </span>
                    </BandText>
                    <span data-section-count="" className="ml-auto whitespace-nowrap text-caption text-muted-foreground">
                      <SectionCount span={info.span} />
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            );
          }
          const faded = focus !== null && !focus.rowIds.has(row.id);
          if (row.kind === 'note') {
            if (!scan) {
              return (
                <TableRow key={row.id} ref={rowRef?.(row.id)}>
                  <TableCell colSpan={span} className="text-muted-foreground">
                    <BandText pinned={pinnedKeys.length > 0}>{row.title}</BandText>
                  </TableCell>
                </TableRow>
              );
            }
            // A note starts at the Title column, so it reads as part of the rows around it. The
            // cells before it keep their pins, and its text sticks beside them while scrolling.
            const indent = Math.max(0, titleIndex);
            const titlePin = titleIndex >= 0 ? pin(columns[titleIndex].key) : null;
            return (
              <TableRow
                key={row.id}
                ref={rowRef?.(row.id)}
                data-note=""
                data-faded={faded ? 'true' : undefined}
                className={cn(faded && '[&>td]:opacity-55')}
              >
                {columns.slice(0, indent).map((c) => (
                  <TableCell key={c.key} aria-hidden="true" className={pin(c.key)?.className} style={pin(c.key)?.style} />
                ))}
                <TableCell colSpan={span - indent} className="text-muted-foreground">
                  <span
                    className={cn('inline-flex items-center gap-2', titlePin && 'md:sticky')}
                    style={titlePin ? { left: titlePin.style.left } : undefined}
                  >
                    <StickyNote aria-hidden="true" data-note-icon="" className="size-3.5 shrink-0" />
                    {row.title}
                  </span>
                </TableCell>
              </TableRow>
            );
          }
          const mark = followMark(follow, row.id);
          const { highlight, countdown } = currentLook(follow, mark);
          const focused = focus !== null && focus.rowIds.has(row.id);
          const problemTone = problemTones?.get(row.id);
          return (
            <TableRow
              key={row.id}
              ref={rowRef?.(row.id)}
              data-row-id={row.id}
              data-problem={problemTone}
              data-live={mark}
              data-mine={mineIds?.has(row.id) ? 'true' : undefined}
              data-focused={focused ? 'true' : undefined}
              data-faded={faded ? 'true' : undefined}
              className={cn(
                focused && 'bg-accent-tint pin-wash-accent hover:bg-accent-tint',
                faded && '[&>td]:opacity-55',
                mark === 'done' && 'bg-well-tint pin-wash-well',
                mark === 'current' && (highlight ? 'bg-accent-tint' : 'relative isolate'),
                mark === 'current' && 'pin-wash-accent',
              )}
            >
              {columns.map((c, i) => (
                <TableCell
                  key={c.key}
                  data-pinned={pin(c.key) ? 'true' : undefined}
                  style={pin(c.key)?.style}
                  className={cn(
                    pin(c.key)?.className,
                    // A flagged row's edge wins over the reader's own-row edge (editors and booked
                    // readers never overlap today, but the rule is set here).
                    i === 0 && !problemTone && mineIds?.has(row.id) && 'border-l-2 border-l-primary',
                    i === 0 && problemTone && 'relative',
                    c.kind === 'title' && 'text-foreground',
                    scan && c.kind === 'time' && 'text-body font-semibold text-foreground',
                    scan && c.kind === 'title' && 'text-body font-medium',
                    scan && (c.kind === 'duration' || c.kind === 'cell') && 'text-muted-foreground',
                    problemTone && c.kind === 'duration' && row.timed && row.durationSeconds === 0 && cn('font-semibold', TONES.waiting.fg),
                    c.kind === 'cell' && 'whitespace-pre-wrap',
                    mark === 'done' && 'text-muted-foreground',
                    mark === 'current' && c.kind === 'title' && 'font-semibold',
                  )}
                >
                  {i === 0 && problemTone && (
                    <span
                      aria-hidden="true"
                      data-problem-edge=""
                      className={cn('pointer-events-none absolute inset-y-0 left-0 w-[3px]', TONES[problemTone].dot)}
                    />
                  )}
                  {mark === 'current' && !highlight && i === fillIndex && <FollowFill progress={follow?.progress ?? 0} />}
                  {columnValue(row, c, countdown, valueOpts)}
                  {!row.timed && c.key === markerKey && <NotTimedPill />}
                </TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/**
 * The same rows for a phone: each item leads with its start time and title, then lists its
 * other columns as label and value pairs in the sheet's order (empty values left out).
 * Sections and notes stay bands, whatever columns are shown.
 */
export function RunOfShowReadList({ view, columns, follow, rowRef }: Omit<Props, 'useColumnWidths' | 'hideHeader'>) {
  const { t } = useTranslation('runOfShow');
  const time = columns.find((c) => c.kind === 'time');
  const title = columns.find((c) => c.kind === 'title');
  const details = columns.filter((c) => c.kind !== 'time' && c.kind !== 'title');

  return (
    <ul role="list" className="m-0 list-none overflow-hidden rounded-card border border-border p-0 text-control">
      {view.rows.map((row) => {
        if (row.kind === 'section') {
          return (
            <li key={row.id} ref={rowRef?.(row.id)} className="border-b border-border bg-well-tint px-4 py-2 font-semibold last:border-b-0">
              {row.title}
            </li>
          );
        }
        if (row.kind === 'note') {
          return (
            <li key={row.id} ref={rowRef?.(row.id)} className="border-b border-border px-4 py-2.5 text-muted-foreground last:border-b-0">
              {row.title}
            </li>
          );
        }
        const mark = followMark(follow, row.id);
        const { highlight, countdown } = currentLook(follow, mark);
        const pairs = details
          .map((c) => ({ col: c, value: columnValue(row, c, countdown) }))
          .filter((p) => p.value !== null);
        const titleText = title && row.title !== '' ? row.title : null;
        return (
          <li
            key={row.id}
            ref={rowRef?.(row.id)}
            data-live={mark}
            className={cn(
              'border-b border-border px-4 py-2.5 last:border-b-0',
              mark === 'done' && 'bg-well-tint text-muted-foreground',
              mark === 'current' && (highlight ? 'bg-accent-tint' : 'relative isolate'),
            )}
          >
            {mark === 'current' && !highlight && <FollowFill progress={follow?.progress ?? 0} />}
            {(time || titleText || !row.timed) && (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                {time && (
                  <span className="text-muted-foreground">
                    <StartValue row={row} />
                  </span>
                )}
                {titleText && (
                  <span className={cn('min-w-0 font-semibold', mark !== 'done' && 'text-foreground')}>{titleText}</span>
                )}
                {!row.timed && <StatusPill tone="neutral">{t('grid.notTimed')}</StatusPill>}
              </div>
            )}
            {pairs.length > 0 && (
              <dl className="m-0 mt-1.5 grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                {pairs.map(({ col, value }) => (
                  <Fragment key={col.key}>
                    <dt className="truncate text-muted-foreground">
                      {col.kind === 'duration' && countdown !== null ? t('public.liveLeft') : col.label}
                    </dt>
                    <dd className={cn('m-0', col.kind === 'cell' && 'whitespace-pre-wrap')}>{value}</dd>
                  </Fragment>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ul>
  );
}
