import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Metric } from '@/components/ui/metric';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/features/i18n/LanguageContext';
import { useCopyRunOfShow, useEnsureRunOfShowSheet, useRunOfShowCopySources } from '@/hooks/useRunOfShow';
import { useMyBookingStatusOnDate } from '@/hooks/useMyBookingStatusOnDate';
import { useRunOfShowAccess } from '@/hooks/useRunOfShowAccess';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { useRunOfShowDate } from '@/hooks/useRunOfShowDate';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { formatDateDMY } from '@/lib/dates';
import { sortCopySources, suggestCopySource } from '@/lib/runOfShow/copySource';
import { anchorForSession } from '@/lib/runOfShow/timing';
import { showIdentityLabel } from '@/types';
import { RunOfShowHeader, type RunOfShowSession } from '@/components/runOfShow/RunOfShowHeader';
import { RunOfShowGrid } from '@/components/runOfShow/RunOfShowGrid';
import { RunOfShowReadTable } from '@/components/runOfShow/RunOfShowReadTable';
import { StartFromPanel } from '@/components/runOfShow/StartFromPanel';
import { CopySourceDialog } from '@/components/runOfShow/CopySourceDialog';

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

  const { sheetQuery, sheet, rows, view, showArtists, booked } = useRunOfShowView({
    showDateId,
    anchor,
    plannedMinutes: date?.duration_minutes ?? null,
    enabled: canView,
  });
  useRunOfShowRealtime(sheet?.id ?? null, canView);

  // Copy sources: editors only. Until they load the start panel offers Start blank alone.
  const copy = useCopyRunOfShow();
  const sourcesQuery = useRunOfShowCopySources(date?.show_id ?? null, canEdit);
  const allSources = sourcesQuery.data;
  const sources = useMemo(() => sortCopySources(allSources ?? [], showDateId), [allSources, showDateId]);
  const suggestion = useMemo(
    () => (date ? suggestCopySource(allSources ?? [], { showDateId, date: date.date, venue: date.venue }) : null),
    [allSources, date, showDateId],
  );
  const copiedFrom = sheet?.copied_from_sheet_id
    ? (allSources ?? []).find((s) => s.sheetId === sheet.copied_from_sheet_id) ?? null
    : null;
  const rowCount = rows?.length ?? 0;
  const [picking, setPicking] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const replaceSource = replacing ? sources.find((s) => s.sheetId === replacing) ?? null : null;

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

  const busy = copy.isPending || ensure.isPending;
  const isFilled = !!sheet && rowCount > 0;
  function copyInto(sourceSheetId: string, replace = false) {
    if (copy.isPending) return;
    copy.mutate(
      { showDateId: date!.id, sourceSheetId, replace },
      {
        onSuccess: () => {
          setPicking(false);
          setReplacing(null);
        },
      },
    );
  }
  function onPicked(sourceSheetId: string) {
    if (isFilled) {
      // A filled sheet is replaced only after the editor confirms it.
      setPicking(false);
      setReplacing(sourceSheetId);
    } else {
      copyInto(sourceSheetId);
    }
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
      <StartFromPanel
        suggestion={suggestion}
        hasOtherSources={sources.some((s) => s.sheetId !== suggestion?.sheetId)}
        onCopy={copyInto}
        onPick={() => setPicking(true)}
        onStartBlank={() => {
          if (!ensure.isPending) ensure.mutate({ showDateId: date.id, lang });
        }}
        busy={busy}
      />
    ) : (
      <EmptyState title={t('editor.notReady')} reason={t('editor.notReadyReason')} />
    );
  } else {
    body = canEdit ? (
      <div className="space-y-4">
        {rowCount === 0 && (
          <StartFromPanel
            suggestion={suggestion}
            hasOtherSources={sources.some((s) => s.sheetId !== suggestion?.sheetId)}
            onCopy={copyInto}
            onPick={() => setPicking(true)}
            busy={busy}
          />
        )}
        <RunOfShowGrid sheet={sheet} view={view} columns={sheet.columns} showArtists={showArtists} booked={booked} />
      </div>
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
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="m-0 text-control text-muted-foreground">
            {canEdit ? t('editor.artistsCanRead') : t('editor.readOnly')}
          </p>
          {canEdit && copiedFrom && (
            <p className="m-0 text-control text-muted-foreground">
              {t('copy.copiedFrom', { date: formatDateDMY(copiedFrom.date) })}
            </p>
          )}
          {canEdit && isFilled && sources.length > 0 && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setPicking(true)}>
              {t('copy.copyFromAnother')}
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto">{body}</div>
      {canEdit && (
        <>
          <CopySourceDialog open={picking} onOpenChange={setPicking} sources={sources} onSelect={onPicked} />
          <AlertDialog open={replaceSource !== null} onOpenChange={(open) => !open && setReplacing(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {replaceSource && (
                    <Trans
                      t={t}
                      i18nKey="copy.replaceTitle"
                      values={{ count: rowCount, date: formatDateDMY(replaceSource.date) }}
                      components={{ n: <Metric size="body" className="text-lg">{null}</Metric> }}
                    />
                  )}
                </AlertDialogTitle>
                <AlertDialogDescription>{t('copy.replaceBody')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('copy.cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  className={buttonVariants({ variant: 'destructive' })}
                  disabled={busy}
                  onClick={(e) => {
                    // Keep the dialog open until the copy lands; it closes on success.
                    e.preventDefault();
                    if (replaceSource) copyInto(replaceSource.sheetId, true);
                  }}
                >
                  {t('copy.replaceConfirm')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  );
}
