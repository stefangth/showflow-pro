import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SpeakerTimer } from '@/components/runOfShow/timer/SpeakerTimer';
import { toLiveRow } from '@/components/runOfShow/follow/followTiming';
import { useAuth } from '@/features/auth/AuthContext';
import { usePublicVocabulary } from '@/features/i18n/usePublicVocabulary';
import { useViewerFormatBridge } from '@/hooks/useDateFormat';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useMyBookingStatusOnDate } from '@/hooks/useMyBookingStatusOnDate';
import { useRunOfShowAccess } from '@/hooks/useRunOfShowAccess';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { useRunOfShowDate } from '@/hooks/useRunOfShowDate';
import { useRunOfShowFollow } from '@/hooks/useRunOfShowFollow';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { useViewerZone, useWorkspaceZone } from '@/hooks/useWorkspaceZone';
import { normalizeBuiltinColumns } from '@/lib/runOfShow/columns';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import { nextSessionStartMs, timerFace } from '@/lib/runOfShow/timer';
import { zoneForDate } from '@/lib/timeZones';
import { showIdentityLabel } from '@/types';

/** The face and the clock tick here, so only the timer re-renders each second. */
function TimerSurface({
  showTitle,
  dateKey,
  sessionTimes,
  live,
  rows,
  titleShown,
  plannedMinutes,
  offsetMs,
  venueZone,
  viewerZone,
  reconnecting,
}: {
  showTitle: string;
  dateKey: string;
  sessionTimes: Array<string | null>;
  live: RunOfShowLiveState | null;
  rows: LiveRow[];
  titleShown: boolean;
  plannedMinutes: number | null;
  offsetMs: number;
  venueZone: string;
  viewerZone: string;
  reconnecting: boolean;
}) {
  const nowMs = useServerNow(offsetMs, 1000);
  const face = timerFace({
    state: live,
    rows,
    titleShown,
    plannedStartMs: nextSessionStartMs({ dateKey, sessionTimes, zone: venueZone, nowMs }),
    plannedMinutes,
    nowMs,
  });
  return (
    <SpeakerTimer
      showTitle={showTitle}
      face={face}
      nowMs={nowMs}
      venueZone={venueZone}
      viewerZone={viewerZone}
      reconnecting={reconnecting}
    />
  );
}

/**
 * The in-app speaker timer for one date (Decision 16): full screen, no app chrome, opened in its
 * own window from the live bar or the date tab. Anyone who can view the sheet may open it. Staff
 * read the live state over realtime, a booked artist over the polled follow read.
 */
export default function RunOfShowTimerPage() {
  const { showDateId = '' } = useParams<{ showDateId: string }>();
  const { t } = useTranslation('runOfShow');
  const navigate = useNavigate();
  // This window has no AppLayout, so neither its language_packages gate nor its VocabularyBridge
  // runs here. The public share page's hook does both: the org's vocabulary, and English unless
  // the org is entitled to German. Both wait (null) until the org and its entitlements load.
  const { currentOrg } = useAuth();
  const entitlements = useEntitlements();
  usePublicVocabulary(
    currentOrg?.org_kind ?? null,
    currentOrg && !entitlements.isLoading ? entitlements.features.has('language_packages') : null,
  );
  const back = useRunOfShowBackLink();
  const orgZone = useWorkspaceZone();
  const viewerZone = useViewerZone();
  // No AppLayout here either, so set the signed-in person's date and time format ourselves.
  useViewerFormatBridge();
  const dateQuery = useRunOfShowDate(showDateId);
  const date = dateQuery.data ?? null;
  const myBooking = useMyBookingStatusOnDate(showDateId);
  const { canView, pending } = useRunOfShowAccess(myBooking.status);

  const { sheetQuery, sheet, view, isStaff } = useRunOfShowView({
    showDateId,
    anchor: null,
    plannedMinutes: date?.duration_minutes ?? null,
    enabled: canView,
  });
  // Rows edited during the show reach the timer too.
  useRunOfShowRealtime(sheet?.id ?? null, canView);
  const follow = useRunOfShowFollow({ sheetId: sheet?.id ?? null, staff: isStaff, enabled: canView });
  const liveRows = useMemo(() => view.rows.map(toLiveRow), [view.rows]);

  // Hold the skeleton until entitlements load, so a stored German language never flashes for an
  // org without language_packages.
  if (
    entitlements.isLoading ||
    dateQuery.isLoading ||
    pending ||
    myBooking.isLoading ||
    (canView && sheetQuery.isLoading)
  ) {
    return (
      <main className="min-h-dvh space-y-3 bg-accent-900 p-6" data-testid="run-of-show-timer-loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  // A missing date, an unreadable date and a viewer without access all look the same.
  if (!date || !canView) {
    return (
      <main className="min-h-dvh bg-background p-6">
        <EmptyState title={t('editor.notFound')} action={{ label: t(back.labelKey), onClick: () => navigate(back.to) }} />
      </main>
    );
  }

  // One rule for both timers: a sheet that hides Title hides it on the timer too.
  const titleShown = sheet ? normalizeBuiltinColumns(sheet.builtin_columns).title?.visible !== false : true;

  return (
    <main>
      <TimerSurface
        showTitle={showIdentityLabel(date.show)}
        dateKey={date.date}
        sessionTimes={[date.session_1, date.session_2, date.session_3]}
        live={follow.live}
        rows={liveRows}
        titleShown={titleShown}
        plannedMinutes={date.duration_minutes ?? null}
        offsetMs={follow.offsetMs}
        venueZone={zoneForDate(date, orgZone)}
        viewerZone={viewerZone}
        reconnecting={follow.reconnecting}
      />
    </main>
  );
}
