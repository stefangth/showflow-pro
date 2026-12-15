import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/features/i18n/LanguageContext';
import { useEnsureRunOfShowSheet } from '@/hooks/useRunOfShow';
import { useMyBookingStatusOnDate } from '@/hooks/useMyBookingStatusOnDate';
import { useRunOfShowAccess } from '@/hooks/useRunOfShowAccess';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { useRunOfShowDate } from '@/hooks/useRunOfShowDate';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { anchorForSession } from '@/lib/runOfShow/timing';
import { showIdentityLabel } from '@/types';
import { RunOfShowHeader, type RunOfShowSession } from '@/components/runOfShow/RunOfShowHeader';
import { RunOfShowGrid } from '@/components/runOfShow/RunOfShowGrid';
import { RunOfShowReadTable } from '@/components/runOfShow/RunOfShowReadTable';

const SESSIONS: RunOfShowSession[] = [1, 2, 3];

function NotFound() {
  const { t } = useTranslation('runOfShow');
  const navigate = useNavigate();
  const back = useRunOfShowBackLink();
  return (
    <EmptyState
      title={t('editor.notFound')}
      action={{ label: t(back.labelKey), onClick: () => navigate(back.to) }}
    />
  );
}

/** The run of show for one date: header, session switch and the sheet. */
export default function RunOfShowPage() {
  const { showDateId = '' } = useParams<{ showDateId: string }>();
  const { t } = useTranslation('runOfShow');
  const { lang } = useLanguage();
  const dateQuery = useRunOfShowDate(showDateId);
  const date = dateQuery.data ?? null;
  const myBooking = useMyBookingStatusOnDate(showDateId);
  const { canView, canEdit, pending } = useRunOfShowAccess(myBooking.status);
  const ensure = useEnsureRunOfShowSheet();

  const sessions = date ? SESSIONS.filter((n) => anchorForSession(date, n) !== null) : [];
  const [picked, setPicked] = useState<RunOfShowSession | null>(null);
  const session = picked && sessions.includes(picked) ? picked : (sessions[0] ?? 1);
  const anchor = date ? anchorForSession(date, session) : null;

  const { sheetQuery, sheet, view, showArtists, booked } = useRunOfShowView({
    showDateId,
    anchor,
    plannedMinutes: date?.duration_minutes ?? null,
    enabled: canView,
  });
  useRunOfShowRealtime(sheet?.id ?? null, canView);

  if (dateQuery.isLoading || pending || myBooking.isLoading) {
    return (
      <div className="space-y-3 p-6" data-testid="run-of-show-page-loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  // A missing date, an unreadable date and a viewer without access all look the same.
  if (!date || !canView) {
    return (
      <div className="p-6">
        <NotFound />
      </div>
    );
  }

  let body: React.ReactNode;
  if (sheetQuery.isLoading) {
    body = <Skeleton className="h-40 w-full" data-testid="run-of-show-loading" />;
  } else if (sheetQuery.isError) {
    body = (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{t('editor.loadError')}</AlertDescription>
      </Alert>
    );
  } else if (!sheet) {
    body = canEdit ? (
      <EmptyState
        title={t('editor.emptyTitle')}
        body={t('editor.emptyBody')}
        action={{
          label: t('editor.startBlank'),
          onClick: () => {
            if (!ensure.isPending) ensure.mutate({ showDateId: date.id, lang });
          },
        }}
      />
    ) : (
      <EmptyState title={t('editor.notReady')} reason={t('editor.notReadyReason')} />
    );
  } else {
    body = canEdit ? (
      <RunOfShowGrid sheet={sheet} view={view} columns={sheet.columns} showArtists={showArtists} booked={booked} />
    ) : (
      <RunOfShowReadTable view={view} columns={sheet.columns} showArtists={showArtists} />
    );
  }

  return (
    <div className="min-w-0 space-y-4 p-6">
      <RunOfShowHeader
        showTitle={showIdentityLabel(date.show)}
        dateIso={date.date}
        venue={date.venue}
        sessions={sessions}
        session={session}
        onSessionChange={setPicked}
        totalSeconds={view.totalSeconds}
        delta={view.delta}
      />
      {sheet && (
        <p className="m-0 text-control text-muted-foreground">
          {canEdit ? t('editor.artistsCanRead') : t('editor.readOnly')}
        </p>
      )}
      <div className="overflow-x-auto">{body}</div>
    </div>
  );
}
