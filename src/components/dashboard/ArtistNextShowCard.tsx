import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { format, formatDistanceToNow, isToday, isTomorrow } from 'date-fns';
import { ListOrdered } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { TotalVsPlan } from '@/components/runOfShow/TotalVsPlan';
import { ROUTES, runOfShowPath } from '@/config/app.config';
import { useMyRunOfShowDates } from '@/hooks/useMyRunOfShowDates';
import { useRunOfShowArtistNames } from '@/hooks/useRunOfShow';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useFeature } from '@/hooks/useEntitlements';
import { useBookingFlow } from '@/hooks/useBookingFlow';
import { BOOKING_FLOW_DEFAULTS } from '@/lib/bookingFlow';
import { bookingStatusLabels } from '@/lib/flowCopy';
import { dfLocale, parseDateOnly } from '@/lib/dates';
import { viewForMyDate, wholeMinutes, type MyMoment } from '@/lib/runOfShow/myMoments';
import { showIdentityLabel } from '@/types';
import { cn } from '@/lib/utils';

/** The sheet's realtime also refreshes the artist's own list, which is cached under ['bookings']. */
const MINE_KEYS = [['bookings', 'run-of-show-mine']] as const;

/** Renders a translated sentence whose one number is a Metric (the {{n}} placeholder). */
function MetricSentence({ text, n, className }: { text: (n: string) => string; n: number; className?: string }) {
  const [before, after = ''] = text('\u0000').split('\u0000');
  return (
    <span className={className}>
      {before}
      <Metric size="body">{n}</Metric>
      {after}
    </span>
  );
}

function clock(value: string): string {
  return value.slice(0, 5);
}

/** Length of a row in whole minutes, at least 1 for any timed row; null when untimed. */
function lengthMinutes(seconds: number | null): number | null {
  if (seconds === null || seconds <= 0) return null;
  return Math.max(1, Math.round(seconds / 60));
}

/**
 * Artist dashboard: the next upcoming date the artist is booked on that has a run of show.
 * Leads with when they are on, lists their later moments, and shows the whole running order
 * beside it with their rows marked. Renders nothing when there is no such date, while it
 * loads, or when it fails (the run of show is always one click away from Availability too).
 */
export function ArtistNextShowCard() {
  const { t } = useTranslation('dashboard');
  const { t: tFlow } = useTranslation('flowCopy');
  const { data, artistId } = useMyRunOfShowDates();
  const next = data?.[0] ?? null;
  const namesQuery = useRunOfShowArtistNames(next?.sheet.id ?? null);
  useRunOfShowRealtime(next?.sheet.id ?? null, !!next, undefined, MINE_KEYS);
  const bookingFlowOn = useFeature('booking_flow');
  const flow = useBookingFlow().data ?? BOOKING_FLOW_DEFAULTS;

  if (!next || !artistId) return null;

  const { anchor, view, moments } = viewForMyDate(next, artistId, namesQuery.data ?? []);
  const mine = new Set(moments.map((m) => m.rowId));
  const [first, ...later] = moments;
  const date = parseDateOnly(next.date);
  const dayLabel = isToday(date)
    ? t('artist.nextShow.today')
    : isTomorrow(date)
      ? t('artist.nextShow.tomorrow')
      : format(date, 'EEE d MMM', { locale: dfLocale() });
  const statusLabel = bookingStatusLabels(flow, tFlow)[next.bookingStatus] ?? next.bookingStatus;
  const href = runOfShowPath(next.showDateId);
  const updated = formatDistanceToNow(new Date(next.sheet.updated_at), { addSuffix: true, locale: dfLocale() });

  return (
    <Card className="overflow-hidden" aria-labelledby="artist-next-show-title" role="region">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Eyebrow tone="accent">{t('artist.nextShow.eyebrow')}</Eyebrow>
              <StatusPill tone={next.bookingStatus === 'confirmed' ? 'confirmed' : 'waiting'}>{statusLabel}</StatusPill>
            </div>
            <h2 id="artist-next-show-title" className="m-0 font-display text-title font-semibold tracking-tight">
              {showIdentityLabel(next.show)}
            </h2>
            <p className="m-0 text-body text-muted-foreground">
              <Metric size="body">{dayLabel}</Metric>
              {next.venue ? ` · ${next.venue}` : ''}
              {anchor && (
                <>
                  {' · '}
                  {t('artist.nextShow.starts')} <Metric size="body">{clock(anchor)}</Metric>
                </>
              )}
            </p>
          </div>

          {first ? (
            <MomentHero moment={first} />
          ) : (
            <p className="m-0 rounded-card bg-accent-tint p-4 text-body">{t('artist.nextShow.notOnRow')}</p>
          )}

          {later.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Eyebrow>{t('artist.nextShow.later')}</Eyebrow>
              <ol className="m-0 flex list-none flex-col p-0 text-body">
                {later.map((m) => (
                  <li
                    key={m.rowId}
                    className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-3 border-t border-border py-2.5"
                  >
                    <TimeOrOffset moment={m} />
                    <span className="min-w-0 truncate">
                      {m.title}
                      {m.withNames.length > 0 && (
                        <span className="text-muted-foreground"> · {t('artist.nextShow.with', { names: m.withNames.join(', ') })}</span>
                      )}
                    </span>
                    {lengthMinutes(m.durationSeconds) !== null && (
                      <MetricSentence
                        className="text-control text-muted-foreground"
                        text={(n) => t('artist.nextShow.minutes', { n })}
                        n={lengthMinutes(m.durationSeconds)!}
                      />
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link to={href}>
                <ListOrdered className="h-4 w-4" aria-hidden="true" />
                {t('artist.nextShow.open')}
              </Link>
            </Button>
            {bookingFlowOn && (
              <Link to={ROUTES.AVAILABILITY} className="text-control font-medium text-primary hover:underline">
                {t('artist.nextShow.allDates')}
              </Link>
            )}
            <span className="ml-auto text-control text-muted-foreground">
              {t('artist.nextShow.updated', { when: updated })}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border bg-well-tint p-6 lg:border-l lg:border-t-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Eyebrow>{t('artist.nextShow.runningOrder')}</Eyebrow>
            <TotalVsPlan totalSeconds={view.totalSeconds} delta={view.delta} />
          </div>
          <ol className="m-0 flex max-h-96 list-none flex-col overflow-y-auto p-0 text-control">
            {view.rows.map((row) => {
              if (row.kind === 'note') return null;
              if (row.kind === 'section') {
                return (
                  <li key={row.id} className="py-2">
                    <Eyebrow section>{row.title}</Eyebrow>
                  </li>
                );
              }
              const isMine = mine.has(row.id);
              return (
                <li
                  key={row.id}
                  className={cn(
                    'grid grid-cols-[3rem_minmax(0,1fr)] gap-2.5 py-1.5',
                    isMine
                      ? 'rounded-control bg-accent-tint px-2 font-medium text-accent-text -mx-2'
                      : 'border-t border-border',
                  )}
                >
                  <Metric size="body" className={isMine ? undefined : 'text-muted-foreground'}>
                    {row.startClock ?? ''}
                  </Metric>
                  <span className="min-w-0 truncate">
                    {row.title}
                    {isMine && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{t('artist.nextShow.you')}</span>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Card>
  );
}

function TimeOrOffset({ moment }: { moment: MyMoment }) {
  const { t } = useTranslation('dashboard');
  if (moment.startClock) {
    return <Metric size="body" className="font-semibold">{moment.startClock}</Metric>;
  }
  return (
    <MetricSentence
      className="text-control text-muted-foreground"
      text={(n) => t('artist.nextShow.plusMinutes', { n })}
      n={wholeMinutes(moment.offsetSeconds)}
    />
  );
}

/** "You're on at 19:42", or how long after the start when the date has no session time. */
function MomentHero({ moment }: { moment: MyMoment }) {
  const { t } = useTranslation('dashboard');
  const length = lengthMinutes(moment.durationSeconds);
  const afterStart = wholeMinutes(moment.offsetSeconds);
  return (
    <div className="flex items-center gap-5 rounded-card bg-accent-tint px-5 py-4">
      {moment.startClock && (
        <div className="flex shrink-0 flex-col gap-0.5">
          <Eyebrow tone="accent">{t('artist.nextShow.onAt')}</Eyebrow>
          <Metric size="lg" className="text-display-sm leading-none text-accent-text">
            {moment.startClock}
          </Metric>
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <span className="truncate text-lead font-semibold">{moment.title}</span>
        {(length !== null || moment.withNames.length > 0) && (
          <span className="text-control text-muted-foreground">
            {length !== null && (
              <MetricSentence text={(n) => t('artist.nextShow.minutes', { n })} n={length} />
            )}
            {length !== null && moment.withNames.length > 0 && ' · '}
            {moment.withNames.length > 0 && t('artist.nextShow.with', { names: moment.withNames.join(', ') })}
          </span>
        )}
        <span className="text-control text-muted-foreground">
          {afterStart === 0 ? (
            t('artist.nextShow.atStart')
          ) : (
            <MetricSentence text={(n) => t('artist.nextShow.afterStart', { n })} n={afterStart} />
          )}
        </span>
      </div>
    </div>
  );
}

