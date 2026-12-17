import { useServerNow } from '@/hooks/useRunOfShowLive';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { RunOfShowReadList, RunOfShowReadTable } from '../RunOfShowReadTable';
import { FollowFooter } from './FollowFooter';
import { FollowHeader } from './FollowHeader';
import { JumpToNow } from './JumpToNow';
import { followRowProps } from './followTiming';

/**
 * The page variant of the follow header with its own one second clock, so only the header
 * re-renders as the countdown ticks.
 */
export function FollowPageHeader({
  live,
  rows,
  plannedEndMs,
  offsetMs,
  venueZone,
  viewerZone,
}: {
  live: RunOfShowLiveState;
  rows: LiveRow[];
  plannedEndMs: number | null;
  offsetMs: number;
  venueZone: string;
  viewerZone: string;
}) {
  const nowMs = useServerNow(offsetMs, 1000);
  return (
    <FollowHeader
      variant="page"
      live={live}
      rows={rows}
      plannedEndMs={plannedEndMs}
      nowMs={nowMs}
      venueZone={venueZone}
      viewerZone={viewerZone}
    />
  );
}

/**
 * The read rows of a follow view with their live marks (done rows muted, the current row
 * filled by its progress with its countdown), ticking once a second. `list` renders the phone
 * list, otherwise the table.
 */
export function FollowRows({
  live,
  view,
  liveRows,
  columns,
  offsetMs,
  rowRef,
  list = false,
  useColumnWidths = false,
  mineIds,
}: {
  live: RunOfShowLiveState;
  view: { rows: RunOfShowViewRow[] };
  liveRows: LiveRow[];
  columns: DisplayColumn[];
  offsetMs: number;
  rowRef: (id: string) => (el: HTMLElement | null) => void;
  list?: boolean;
  useColumnWidths?: boolean;
  /** The viewer's own rows, marked in the table. */
  mineIds?: ReadonlySet<string>;
}) {
  const nowMs = useServerNow(offsetMs, 1000);
  const follow = followRowProps(live, liveRows, nowMs);
  return list ? (
    <RunOfShowReadList view={view} columns={columns} follow={follow} rowRef={rowRef} />
  ) : (
    <RunOfShowReadTable
      view={view}
      columns={columns}
      useColumnWidths={useColumnWidths}
      follow={follow}
      rowRef={rowRef}
      mineIds={mineIds}
    />
  );
}

/**
 * The bottom of a follow page, sticky at the bottom of the viewport: Jump to now once the
 * viewer scrolled away, then the Follow switch and when the view last heard from the server.
 * On the desktop full view this is approval item E, built as proposed.
 */
export function FollowStickyFooter({
  follow,
  setFollow,
  jumpToNow,
  updatedAt,
  reconnecting,
  tracking,
  viewerZone,
}: {
  follow: boolean;
  setFollow: (v: boolean) => void;
  jumpToNow: () => void;
  updatedAt: Date | null;
  reconnecting: boolean;
  tracking?: boolean;
  viewerZone?: string;
}) {
  return (
    <div data-follow-footer="" className="sticky bottom-0 z-10">
      {!follow && (
        <div className="flex justify-center pb-3">
          <JumpToNow onClick={jumpToNow} />
        </div>
      )}
      <FollowFooter
        follow={follow}
        onFollowChange={setFollow}
        updatedAt={updatedAt}
        reconnecting={reconnecting}
        tracking={tracking}
        viewerZone={viewerZone}
      />
    </div>
  );
}
