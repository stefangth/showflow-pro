import type { CSSProperties, MouseEvent } from 'react';
import { useMemo, useState } from 'react';
import { format, startOfWeek } from 'date-fns';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import type { ActionGates, ProducerActionKey, ProducerDateEntry, ProducerStatus } from '@/lib/calendar/types';
import { PRODUCER_TONES, TONE_TEXT } from '@/lib/calendar/tone';
import { dfLocale, toDateKey } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Eyebrow } from '@/components/ui/eyebrow';
import { HireOrderStatusBadge } from '@/components/hireOrders/HireOrderStatusBadge';
import { buildAgendaRows, type AgendaGrouping } from '@/lib/calendar/agendaRows';
import type { RunOfShowCardContext } from '@/lib/calendar/runOfShowAction';
import { FillMeter } from './FillMeter';
import { RunOfShowButton } from './RunOfShowCardParts';
import { formatDayMonth } from '@/lib/dateLabels';
import { useIsMobile } from '@/hooks/use-mobile';
import { useListColumns } from '@/hooks/useListColumns';
import { useWidestWidth } from '@/hooks/useWidestWidth';
import type { ListColumn } from '@/lib/listColumns/fitColumns';
import { ColumnsMenu, HiddenColumnsChip } from '@/components/ui/columns-menu';
import { PINNED, PINNED_HOVER_TINT, PINNED_ON_WELL } from '@/components/ui/pinned-cell';

const AGENDA_GROUPING_STORAGE_KEY = 'showflow.calendar.agendaGrouping';

function readStoredGrouping(): AgendaGrouping {
  try {
    const stored = localStorage.getItem(AGENDA_GROUPING_STORAGE_KEY);
    return stored === 'per-date' || stored === 'per-show' ? stored : 'per-date';
  } catch {
    return 'per-date';
  }
}

/**
 * What a desktop row needs besides the menu's columns, in pixels: the row's padding (14 each
 * side) and border, the {{show}} and venue column (min-w-52 plus its gap), which never hides and
 * is not in the menu, and the action cell. Each menu column's `minWidth` below is its rendered
 * width plus the 14px gap after it, so the sum is exactly the row's width.
 */
const ROW_CHROME = 28 + 2;
const SHOW_COLUMN = 208 + 14;
/**
 * One action width for the header and every row, measured from the widest action this list
 * actually shows (its buttons in this language, or the header chip), so a short English label
 * does not reserve room for the longest German one. Until that is measured, and in a test DOM,
 * the list falls back to room for the widest real labels anywhere, measured in
 * Geist 500 at 13px across every workspace type in English and German. A small button adds 22px
 * (10px padding and a 1px border each side); the run of show button adds 22px more for its 14px
 * icon and 8px gap.
 *
 * - plain: the widest row action is "Engagementvertrag entwerfen" at 186px, so 208px. 224 (w-56).
 * - withRunOfShow: the widest pair is German sport, "Buchen, wer zugesagt hat" (158 + 22 = 180)
 *   beside "Spieltag-Ablauf bearbeiten" (165 + 44 = 209) with an 8px gap, so 397px. The German
 *   production pair is 208 + 179 + 8 = 395. 416 (26rem; the spacing scale stops at 384).
 *
 * A new language is measured like any other once the list renders; only this first-frame
 * fallback would need its labels checked.
 */
const ACTION_WIDTH = { plain: 224, withRunOfShow: 416 } as const;

export type AgendaAction = 'generate' | 'confirm' | 'open';

/** Contextual action per date status (task 12 brief): only these three
 *  statuses carry a row action — cancelled/unconfigured dates get none. A
 *  `fully_filled` date only offers Generate when it has no active order yet
 *  (`hireOrderId == null`); an already-ordered date gets no action here — the
 *  row instead renders its order status badge in the action column. */
const ACTION_BY_STATUS_KEY: Partial<Record<ProducerStatus, { i18nKey: ParseKeys<'bookings'>; action: AgendaAction }>> = {
  fully_filled: { i18nKey: 'calendar.agenda.generateHireOrder', action: 'generate' },
  partially_filled: { i18nKey: 'calendar.agenda.confirmHolds', action: 'confirm' },
  open: { i18nKey: 'calendar.agenda.openCasting', action: 'open' },
};

function actionForEntry(entry: ProducerDateEntry): { i18nKey: ParseKeys<'bookings'>; action: AgendaAction } | undefined {
  if (entry.status === 'fully_filled' && entry.hireOrderId != null) return undefined;
  return ACTION_BY_STATUS_KEY[entry.status];
}

/** Maps a row's resolved `AgendaAction` to the `ActionGates` key that gates
 *  it, so the row's action button can look up the caller's capability gate. */
const GATE_KEY_BY_ACTION: Record<AgendaAction, ProducerActionKey> = {
  confirm: 'confirmHolds',
  generate: 'generateHireOrder',
  open: 'openCasting',
};

const WEEK_OPTS = { weekStartsOn: 1 as const };

interface WeekGroup {
  key: string;
  weekStart: Date;
  entries: ProducerDateEntry[];
}

function groupByWeek(entries: ProducerDateEntry[]): WeekGroup[] {
  const byWeek = new Map<string, WeekGroup>();
  for (const entry of entries) {
    const weekStart = startOfWeek(entry.date, WEEK_OPTS);
    const key = toDateKey(weekStart);
    const group = byWeek.get(key) ?? { key, weekStart, entries: [] };
    group.entries.push(entry);
    byWeek.set(key, group);
  }
  return Array.from(byWeek.values())
    .sort((a, b) => a.weekStart.getTime() - b.weekStart.getTime())
    .map(group => ({
      ...group,
      entries: [...group.entries].sort((a, b) => a.date.getTime() - b.date.getTime()),
    }));
}

interface AgendaLensProps {
  entries: ProducerDateEntry[];
  /** Open THIS row's date. Each row is one entry, so we pass the entry (not
   *  just its calendar day) — a day can carry several dates, and opening "the
   *  first entry on that day" would open the wrong one. */
  onOpenEntry: (entry: ProducerDateEntry) => void;
  onAction: (entry: ProducerDateEntry, action: AgendaAction) => void;
  /** Capability gates for the row action buttons (Confirm holds / Generate
   *  hire order / Open casting). When a row's resolved action is gated
   *  `disabled`, its button renders `disabled` with `title` as its tooltip
   *  instead of firing `onAction`. */
  actionGates?: ActionGates;
  /** Run of show button per row, before the row action. Absent (module off, or not
   *  staff) renders every row exactly as without it. */
  runOfShow?: RunOfShowCardContext;
  className?: string;
}

/**
 * Producer Agenda lens: `entries` grouped into ISO (Monday-first) weeks, each
 * an uppercase week label + a card of rows (design lines 423-464). Each row
 * shows the dow/date, session time, program/venue, a fill meter +
 * `confirmedMain/mainSlots main`, a status badge, and — for
 * fully_filled/partially_filled/open dates only — a single contextual
 * action button (`ACTION_BY_STATUS`). Clicking the row opens that row's date;
 * clicking the action button fires `onAction` instead (its click does not
 * bubble into the row's `onOpenEntry`). Rows reflow to a single-column stack
 * below the `md:` breakpoint (768px, matching `useIsMobile`) via responsive
 * classes — the caller decides what a row tap means (mobile routes it
 * through the day sheet instead of navigating straight to the date; see
 * `CalendarSurface`'s mobile branch), this component just renders.
 */
export function AgendaLens({ entries, onOpenEntry, onAction, actionGates, runOfShow, className }: AgendaLensProps) {
  const { t } = useTranslation('bookings');
  const weeks = groupByWeek(entries);
  const [grouping, setGrouping] = useState<AgendaGrouping>(readStoredGrouping);

  // Columns step aside to fit the list's own width: the fill meter first, then the time.
  // Below md the rows stack, so the stacked layout keeps everything and there is no menu.
  const isMobile = useIsMobile();
  const actionKind = runOfShow ? 'withRunOfShow' : 'plain';
  const { measure: measureAction, width: measuredAction } = useWidestWidth();
  const actionWidth = measuredAction ?? ACTION_WIDTH[actionKind];
  const listColumns = useMemo<ListColumn[]>(
    () => [
      { id: 'date', label: t('calendar.agenda.columns.date'), minWidth: 64 + 14 },
      { id: 'time', label: t('calendar.agenda.columns.time'), minWidth: 80 + 14, autoHide: 2 },
      { id: 'fill', label: t('calendar.agenda.columns.fill'), minWidth: 160 + 14, autoHide: 1 },
      { id: 'status', label: t('calendar.agenda.columns.status'), minWidth: 96 + 14 },
    ],
    [t]
  );
  const { ref: measureList, fit, choices, setChoice, reset, canReset } = useListColumns(
    'dates-agenda',
    listColumns,
    ROW_CHROME + SHOW_COLUMN + actionWidth
  );
  const columnsMenu = { columns: listColumns, fit, choices, onChange: setChoice, onReset: reset, canReset };
  const visible = (id: string) => isMobile || fit.shown.includes(id);
  const overflow = !isMobile && fit.overflow;

  const setGroupingPersisted = (next: AgendaGrouping) => {
    setGrouping(next);
    try {
      localStorage.setItem(AGENDA_GROUPING_STORAGE_KEY, next);
    } catch {
      // localStorage unavailable (e.g. private browsing) — grouping just
      // won't persist across reloads, which is a harmless degradation.
    }
  };

  // The slim header sits at the top of the first week's card, with the chip at its right end.
  const header = (
    <div
      data-testid="agenda-header"
      className="hidden items-center gap-3.5 border-b-[0.5px] border-border bg-well-tint px-3.5 py-2 text-xs font-medium text-muted-foreground md:flex"
    >
      <div className={cn('w-16 shrink-0', overflow && cn(PINNED, PINNED_ON_WELL))}>
        {t('calendar.agenda.columns.date')}
      </div>
      {visible('time') && <div className="w-20 shrink-0">{t('calendar.agenda.columns.time')}</div>}
      <div data-column="show" className={overflow ? 'w-52 shrink-0' : 'min-w-52 flex-1'}>
        {t('calendar.agenda.columns.show')}
      </div>
      {visible('fill') && <div className="w-40 shrink-0">{t('calendar.agenda.columns.fill')}</div>}
      {visible('status') && <div className="w-24 shrink-0">{t('calendar.agenda.columns.status')}</div>}
      <div data-testid="agenda-header-action" className="flex w-[var(--agenda-action)] shrink-0 justify-end">
        <div ref={measureAction} className="inline-flex">
          <HiddenColumnsChip {...columnsMenu} />
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={measureList}
      data-testid="agenda-lens"
      style={{ '--agenda-action': `${actionWidth}px` } as CSSProperties}
      className={cn('flex flex-col gap-5', className)}
    >
      <div className="flex items-center justify-end gap-2 self-end">
        {!isMobile && <ColumnsMenu {...columnsMenu} />}
        <div
          role="group"
          aria-label={t('calendar.agenda.groupingLabel')}
          className="flex items-center justify-end gap-0.5 rounded-control border border-border p-0.5"
        >
          <button
            type="button"
            data-testid="agenda-grouping-per-date"
            aria-pressed={grouping === 'per-date'}
            onClick={() => setGroupingPersisted('per-date')}
            className={cn(
              'rounded-field px-2 py-1 text-xs transition-colors',
              grouping === 'per-date'
                ? 'bg-accent-tint font-medium text-accent-text'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('calendar.agenda.groupingPerDate')}
          </button>
          <button
            type="button"
            data-testid="agenda-grouping-per-show"
            aria-pressed={grouping === 'per-show'}
            onClick={() => setGroupingPersisted('per-show')}
            className={cn(
              'rounded-field px-2 py-1 text-xs transition-colors',
              grouping === 'per-show'
                ? 'bg-accent-tint font-medium text-accent-text'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('calendar.agenda.groupingPerShow')}
          </button>
        </div>
      </div>
      <div data-overflow={overflow ? 'true' : 'false'} className="group/list overflow-x-auto">
        <div className={cn('flex flex-col gap-5', overflow && 'w-max min-w-full')}>
          {weeks.map((week, weekIndex) => (
            <div key={week.key} data-testid={`agenda-week-${week.key}`}>
              <div className="flex items-baseline gap-2.5 pb-2">
                <Eyebrow className="text-primary">
                  {t('calendar.agenda.weekOfHeading', { weekStart: formatDayMonth(week.weekStart) })}
                </Eyebrow>
                <span className="text-eyebrow tabular-nums text-muted-foreground">
                  {t('calendar.agenda.dateCount', { count: week.entries.length })}
                </span>
              </div>
              <div className="overflow-clip rounded-card border-[0.5px] border-border bg-card">
                {weekIndex === 0 && header}
                {week.entries.flatMap(entry => buildAgendaRows(entry, grouping)).map(row => {
                  const toneSpec = PRODUCER_TONES[row.entry.status];
                  const meter =
                    row.entry.mainSlots > 0
                      ? Array.from({ length: row.entry.mainSlots }, (_, i) => ({ filled: i < row.entry.confirmedMain }))
                      : [];
                  const actionDef = actionForEntry(row.entry);
                  const actionGate = actionDef ? actionGates?.[GATE_KEY_BY_ACTION[actionDef.action]] : undefined;
                  const actionDisabled = actionGate?.disabled ?? false;
                  const showRunOfShow = !!runOfShow && row.showAction && row.entry.status !== 'cancelled';

                  return (
                    <div
                      key={row.key}
                      data-testid={`agenda-row-${row.key}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenEntry(row.entry)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                          e.preventDefault();
                          onOpenEntry(row.entry);
                        }
                      }}
                      // Mobile-first: rows stack single-column (spec §4.5); `md:`
                      // restores the desktop single-line row exactly at >=768px
                      // (matching `useIsMobile`'s breakpoint) — every `md:`-only
                      // utility below reproduces a value this row already had.
                      className="group/row flex cursor-pointer flex-col items-start gap-2 border-b-[0.5px] border-border px-3.5 py-3 last:border-b-0 hover:bg-hover-tint md:flex-row md:items-center md:gap-3.5 md:py-2.5"
                    >
                      <div className={cn('shrink-0 md:w-16', overflow && cn(PINNED, PINNED_HOVER_TINT))}>
                        <Eyebrow className="tracking-wide">{format(row.entry.date, 'EEE', { locale: dfLocale() })}</Eyebrow>
                        <p className="text-sm font-semibold tabular-nums text-foreground">
                          {format(row.entry.date, 'd')}
                        </p>
                      </div>
                      {visible('time') && (
                        <div className="flex shrink-0 items-center gap-1.5 md:w-20">
                          <span className="text-xs tabular-nums text-muted-foreground">{row.time}</span>
                          {row.extraSessions > 0 && (
                            <span className="inline-flex items-center rounded-chip bg-accent-tint px-1 text-eyebrow font-medium text-accent-text">
                              +{row.extraSessions}
                            </span>
                          )}
                        </div>
                      )}
                      {/* While the list scrolls, the row is only as wide as its content, so the
                          {{show}} column takes its declared width instead of its longest name. */}
                      <div className={cn('w-full min-w-0', overflow ? 'md:w-52 md:shrink-0' : 'md:min-w-52 md:flex-1')}>
                        <p className="truncate text-control font-semibold text-foreground">{row.entry.program}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[row.entry.venue, row.entry.city].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {visible('fill') && (
                        <div className="flex w-full items-center gap-2 md:w-40 md:shrink-0">
                          {meter.length > 0 && <FillMeter segments={meter} tone={toneSpec.tone} />}
                          <span className={cn('text-eyebrow font-medium tabular-nums', TONE_TEXT[toneSpec.tone])}>
                            {t('calendar.agenda.mainFillCount', { filled: row.entry.confirmedMain, total: row.entry.mainSlots })}
                          </span>
                        </div>
                      )}
                      {visible('status') && (
                        <span
                          data-testid={`agenda-status-${row.key}`}
                          className={cn(
                            'inline-flex h-5 w-24 shrink-0 items-center whitespace-nowrap rounded-chip px-1.5 text-eyebrow font-medium',
                            toneSpec.badgeClass
                          )}
                        >
                          {t(`calendar.producerStatus.${row.entry.status}`)}
                        </span>
                      )}
                      <div
                        className={cn(
                          'flex w-full justify-start md:w-[var(--agenda-action)] md:shrink-0 md:justify-end'
                        )}
                      >
                        {/* The run of show button sits beside the row action. Measured, so the
                            whole list's action width follows the widest one shown. */}
                        <div ref={measureAction} className="inline-flex items-center gap-2 whitespace-nowrap">
                        {runOfShow && showRunOfShow && (
                          <RunOfShowButton ctx={runOfShow} showDateId={row.entry.id} testId={`agenda-ros-${row.entry.id}`} />
                        )}
                        {row.showAction &&
                          (actionDef ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`agenda-action-${row.entry.id}`}
                              disabled={actionDisabled}
                              title={actionDisabled ? actionGate?.title : undefined}
                              onClick={(event: MouseEvent) => {
                                event.stopPropagation();
                                onAction(row.entry, actionDef.action);
                              }}
                            >
                              {t(actionDef.i18nKey)}
                            </Button>
                          ) : (
                            row.entry.status === 'fully_filled' &&
                            row.entry.hireOrderId &&
                            row.entry.hireOrderStatus && (
                              <span data-testid={`agenda-order-status-${row.entry.id}`}>
                                <HireOrderStatusBadge status={row.entry.hireOrderStatus} />
                              </span>
                            )
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
