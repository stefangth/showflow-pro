import { useLayoutEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Metric } from "@/components/ui/metric";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { StageMark } from "@/components/brand/StageMark";
import { BrandWordmark } from "@/components/brand/BrandWordmark";
import { RunOfShowReadList, RunOfShowReadTable } from "@/components/runOfShow/RunOfShowReadTable";
import { usePublicVocabulary } from "@/features/i18n/usePublicVocabulary";
import { usePageDateFormat } from "@/hooks/useDateFormat";
import { useRunOfShowPublicSnapshot } from "@/hooks/useRunOfShow";
import { useBuiltinColumnLabels } from "@/hooks/useBuiltinColumnLabels";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatClockTime, formatDateWithWeekday, formatTimestampLocal } from "@/lib/dates";
import { publicAnchor, publicDisplayColumns, publicViewRows } from "@/lib/runOfShow/publicView";
import { formatDuration, totalSeconds, untimedCount } from "@/lib/runOfShow/timing";
import { UntimedText } from "@/components/runOfShow/TotalVsPlan";
import { FollowPageHeader, FollowRows, FollowStickyFooter } from "@/components/runOfShow/follow/FollowLive";
import { FollowStatePill } from "@/components/runOfShow/follow/FollowStatePill";
import { toLiveRow } from "@/components/runOfShow/follow/followTiming";
import { useFollowScroll } from "@/components/runOfShow/follow/useFollowScroll";
import { publicLiveToState, type RunOfShowPublicTimer } from "@/data/runOfShow";
import { SpeakerTimer } from "@/components/runOfShow/timer/SpeakerTimer";
import { useServerNow } from "@/hooks/useRunOfShowLive";
import { nextSessionStartMs, timerFace, timerRowsToLiveRows } from "@/lib/runOfShow/timer";
import { useViewerZone } from "@/hooks/useWorkspaceZone";
import { isRunning } from "@/lib/runOfShow/live";
import { PinnedScroll } from "@/components/runOfShow/PinnedScroll";

function TopBar() {
  return (
    <div className="flex items-center gap-2 border-b border-border px-6 py-4">
      <StageMark variant="mark" size={24} />
      <BrandWordmark />
    </div>
  );
}

/**
 * A timer link (Decision 12): the full-screen speaker timer, no top bar, no table. Titles come
 * empty when the sheet hides Title, which timerFace reads as hidden. The clock ticks here, so
 * only the timer re-renders each second.
 */
function PublicTimer({
  snapshot,
  offsetMs,
  reconnecting,
  viewerZone,
}: {
  snapshot: RunOfShowPublicTimer;
  offsetMs: number;
  reconnecting: boolean;
  viewerZone: string;
}) {
  const { t } = useTranslation("runOfShow");
  const nowMs = useServerNow(offsetMs, 1000);
  const rows = timerRowsToLiveRows(snapshot.rows);
  const face = timerFace({
    state: publicLiveToState(snapshot.live),
    rows,
    titleShown: true,
    plannedStartMs: nextSessionStartMs({
      dateKey: snapshot.date,
      sessionTimes: snapshot.sessions.map((s) => s.start),
      zone: snapshot.timeZone,
      nowMs,
    }),
    plannedMinutes: snapshot.plannedMinutes,
    nowMs,
  });
  const showTitle = [snapshot.show.program, snapshot.show.subProgram].filter(Boolean).join(" · ") || t("public.untitled");
  return (
    <main>
      <SpeakerTimer
        showTitle={showTitle}
        face={face}
        nowMs={nowMs}
        venueZone={snapshot.timeZone}
        viewerZone={viewerZone}
        reconnecting={reconnecting}
      />
    </main>
  );
}

/**
 * The public, read-only run of show behind a share link: no login, no org context, no
 * navigation. Everything from the snapshot (titles, cells, labels) reaches the DOM as React
 * text children only, never as HTML or markdown.
 */
export default function RunOfShowSharePage() {
  const { token } = useParams<{ token: string }>();
  const { t } = useTranslation("runOfShow");
  const { data, isLoading, isError, refetch, isFetching, reconnecting, offsetMs, dataUpdatedAt } =
    useRunOfShowPublicSnapshot(token);
  const anySnapshot = data?.ok ? data.snapshot : null;
  // A timer link renders as the speaker timer (PublicTimer below), never as a sheet.
  const snapshot = anySnapshot?.kind === "sheet" ? anySnapshot : null;
  // The live show (Decision 2: the current row is named by position, matching the `p<position>`
  // row ids). Live or paused, the page follows it; a rate limited or failed poll keeps the last
  // state counting down and the footer says Reconnecting.
  const publicLive = snapshot ? publicLiveToState(snapshot.live) : null;
  const following = publicLive && isRunning(publicLive) ? publicLive : null;
  const followScroll = useFollowScroll(following?.currentRowId ?? null, !!following);
  const viewerZone = useViewerZone();
  const refusal = data && data.ok === false ? data.reason : null;
  usePublicVocabulary(anySnapshot?.orgKind ?? null, anySnapshot ? anySnapshot.allowGerman : null);
  // A shared page reads in the workspace date and time format, for every viewer.
  usePageDateFormat(anySnapshot?.dateFormat);
  // Default names of built-ins the sheet did not rename, in the viewer's language and vocabulary.
  const builtinLabels = useBuiltinColumnLabels();
  const phone = useIsMobile();

  // Belt and braces next to the vercel.json headers: never indexed, never leaks the token in a
  // Referer. Removed again on unmount so the rest of the app is unaffected. A layout effect,
  // so the tags are in place before the browser paints or loads anything from the page.
  useLayoutEffect(() => {
    const metas = [
      ["robots", "noindex, nofollow"],
      ["referrer", "no-referrer"],
    ].map(([name, content]) => {
      const el = document.createElement("meta");
      el.name = name;
      el.content = content;
      document.head.appendChild(el);
      return el;
    });
    return () => metas.forEach((el) => el.remove());
  }, []);

  const [picked, setPicked] = useState<number | null>(null);

  // A timer link is the speaker timer, full screen: no top bar, no sheet.
  if (anySnapshot?.kind === "timer") {
    return <PublicTimer snapshot={anySnapshot} offsetMs={offsetMs} reconnecting={reconnecting} viewerZone={viewerZone} />;
  }

  let body: React.ReactNode;
  if (snapshot) {
    const sessions = snapshot.sessions;
    const session = sessions.find((s) => s.number === picked)?.number ?? sessions[0]?.number ?? 1;
    const anchor = publicAnchor(snapshot, session);
    const rows = publicViewRows(snapshot, anchor);
    const columns = publicDisplayColumns(snapshot, builtinLabels);
    const liveRows = rows.map(toLiveRow);
    const timedRows = rows.map((r) => ({ id: r.id, kind: r.kind, durationSeconds: r.durationSeconds, timed: r.timed }));
    const total = totalSeconds(timedRows);
    const untimed = untimedCount(timedRows);
    // A link with Time hidden carries no session starts; with Time and Length both hidden it
    // carries no durations either, so the total and the timing captions go too.
    const timeShown = snapshot.columns.some((c) => c.kind === "time");
    const timingShown = timeShown || snapshot.columns.some((c) => c.kind === "duration");
    const title = [snapshot.show.program, snapshot.show.subProgram].filter(Boolean).join(" · ") || t("public.untitled");
    body = (
      <div className="space-y-4">
        <div>
          <PageHeader title={title} sub={snapshot.venue ?? undefined} />
          <p className="m-0 mt-1.5 text-lead text-muted-foreground">
            <Metric size="body">{formatDateWithWeekday(snapshot.date)}</Metric>
          </p>
        </div>
        {following ? (
          <FollowPageHeader
            live={following}
            rows={liveRows}
            plannedEndMs={snapshot.live.plannedEndAt ? Date.parse(snapshot.live.plannedEndAt) : null}
            offsetMs={offsetMs}
            venueZone={snapshot.timeZone}
            viewerZone={viewerZone}
          />
        ) : (
          publicLive?.state === "ended" && (
            <FollowStatePill live={publicLive} currentTitle={null} venueZone={snapshot.timeZone} />
          )
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-control text-muted-foreground">
          <span>
            <Trans
              i18nKey="public.lastUpdated"
              ns="runOfShow"
              values={{ time: formatTimestampLocal(snapshot.updatedAt) }}
              components={{ m: <Metric size="body">{null}</Metric> }}
            />
          </span>
          {timingShown && (
            <span>
              <Trans
                i18nKey="public.total"
                ns="runOfShow"
                values={{ duration: formatDuration(total) }}
                components={{ m: <Metric size="body">{null}</Metric> }}
              />
            </span>
          )}
          {timingShown && untimed > 0 && <UntimedText count={untimed} />}
        </div>
        {sessions.length > 1 && (
          <SegmentedControl
            aria-label={t("public.sessionSwitch")}
            value={String(session)}
            onChange={(v) => setPicked(Number(v))}
            options={sessions.map((s) => ({ value: String(s.number), label: t("editor.session", { n: s.number }) }))}
          />
        )}
        {anchor && (
          <p className="m-0 text-control text-muted-foreground">
            {t("tab.sessionCaption", { session })} <Metric size="body">{formatClockTime(anchor)}</Metric>
          </p>
        )}
        {timeShown && sessions.length === 0 && <p className="m-0 text-control text-muted-foreground">{t("tab.relativeCaption")}</p>}
        {rows.length === 0 ? (
          <EmptyState title={t("public.empty")} body={t("public.emptyReason")} reason={t("public.emptyReason")} />
        ) : following ? (
          <PinnedScroll>
            <FollowRows
              live={following}
              view={{ rows }}
              liveRows={liveRows}
              columns={columns}
              offsetMs={offsetMs}
              rowRef={followScroll.rowRef}
              list={phone}
              useColumnWidths
            />
          </PinnedScroll>
        ) : phone ? (
          <RunOfShowReadList view={{ rows }} columns={columns} />
        ) : (
          <PinnedScroll>
            <RunOfShowReadTable view={{ rows }} columns={columns} useColumnWidths />
          </PinnedScroll>
        )}
        {following && rows.length > 0 && (
          <FollowStickyFooter
            follow={followScroll.follow}
            setFollow={followScroll.setFollow}
            jumpToNow={followScroll.jumpToNow}
            updatedAt={dataUpdatedAt ? new Date(dataUpdatedAt) : null}
            reconnecting={reconnecting}
            viewerZone={viewerZone}
          />
        )}
      </div>
    );
  } else if (isLoading) {
    body = (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  } else if (refusal === "rate_limited") {
    body = <p role="status" className="m-0 py-8 text-center text-control text-muted-foreground">{t("public.rateLimited")}</p>;
  } else if (refusal) {
    const reason = refusal === "revoked" || refusal === "expired" ? refusal : "notFound";
    const why = t(`public.${reason}Reason`);
    body = <EmptyState title={t(`public.${reason}`)} body={why} reason={why} />;
  } else if (isError || !token) {
    body = (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription className="flex flex-wrap items-center gap-3">
          {t("public.loadError")}
          <Button variant="secondary" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            {t("public.retry")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  } else {
    body = null;
  }

  return (
    <main className="min-h-screen bg-background">
      <TopBar />
      <div className="mx-auto max-w-5xl px-4 py-8">{body}</div>
    </main>
  );
}
