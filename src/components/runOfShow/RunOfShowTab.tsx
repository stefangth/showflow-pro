import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Metric } from '@/components/ui/metric';
import { Skeleton } from '@/components/ui/skeleton';
import { runOfShowPath } from '@/config/app.config';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useBookedArtistsForDate,
  useRunOfShow,
  useRunOfShowArtistNames,
} from '@/hooks/useRunOfShow';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { anchorForSession } from '@/lib/runOfShow/timing';
import { buildRunOfShowView } from '@/lib/runOfShow/viewModel';
import { RunOfShowReadTable } from './RunOfShowReadTable';
import { TotalVsPlan } from './TotalVsPlan';

export type RunOfShowTabDate = {
  id: string;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  duration_minutes?: number | null;
};

/** "20:00:00" to "20:00" for display. */
function clock(value: string): string {
  return value.slice(0, 5);
}

/**
 * The cockpit's Run of show tab: a compact read view of the date's running order.
 * Anchors on session 1; the full editor (or full view for readers) is one click away.
 */
export function RunOfShowTab({ showDate, canEdit }: { showDate: RunOfShowTabDate; canEdit: boolean }) {
  const { t } = useTranslation('runOfShow');
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const isStaff = hasRole('admin') || hasRole('producer');

  const sheetQuery = useRunOfShow(showDate.id);
  const sheet = sheetQuery.data?.sheet ?? null;
  const rows = sheetQuery.data?.rows;
  // The tab only mounts for someone who can view, so realtime is always wanted here.
  useRunOfShowRealtime(sheet?.id ?? null, true);

  const namesQuery = useRunOfShowArtistNames(sheet?.id);
  // Booked-artist lookup is staff-only: an artist cannot read other artists' bookings.
  const bookedQuery = useBookedArtistsForDate(isStaff ? showDate.id : null);

  const bookedIds = useMemo(
    () => (isStaff && bookedQuery.data ? new Set(bookedQuery.data.map((b) => b.artistId)) : null),
    [isStaff, bookedQuery.data],
  );

  const anchor = anchorForSession(showDate, 1);
  const view = useMemo(
    () =>
      buildRunOfShowView({
        rows: rows ?? [],
        artistNames: namesQuery.data ?? [],
        bookedArtistIds: bookedIds,
        anchor,
        plannedMinutes: showDate.duration_minutes ?? null,
      }),
    [rows, namesQuery.data, bookedIds, anchor, showDate.duration_minutes],
  );

  if (sheetQuery.isLoading) {
    return (
      <div className="space-y-2" data-testid="run-of-show-loading">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (sheetQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{t('tab.loadError')}</AlertDescription>
      </Alert>
    );
  }

  const href = runOfShowPath(showDate.id);
  const empty = !sheet || (rows ?? []).length === 0;

  if (empty) {
    return canEdit ? (
      <EmptyState title={t('tab.empty')} action={{ label: t('tab.openEditor'), onClick: () => navigate(href) }} />
    ) : (
      <EmptyState title={t('tab.empty')} reason="Readers cannot start a sheet." />
    );
  }

  return (
    <div className="space-y-3">
      <TotalVsPlan totalSeconds={view.totalSeconds} delta={view.delta} />
      <p className="m-0 text-control text-muted-foreground">
        {anchor ? (
          <>
            {t('tab.sessionCaption', { session: 1 })} <Metric size="body">{clock(anchor)}</Metric>
          </>
        ) : (
          t('tab.relativeCaption')
        )}
      </p>
      <RunOfShowReadTable view={view} columns={[]} showArtists={isStaff || (namesQuery.data ?? []).length > 0} />
      <Button asChild variant={canEdit ? 'default' : 'secondary'}>
        <Link to={href}>{canEdit ? t('tab.openEditor') : t('tab.openFullView')}</Link>
      </Button>
    </div>
  );
}
