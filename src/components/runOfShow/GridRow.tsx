import { useCallback, useLayoutEffect, useRef } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { useTranslation } from "react-i18next";
import { GripVertical } from "lucide-react";
import { Metric } from "@/components/ui/metric";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { TONES } from "@/components/ui/tones";
import type { RunOfShowRowKind } from "@/data/runOfShow";
import type { DisplayColumn } from "@/lib/runOfShow/columns";
import {
  formatDurationInput,
  parseDurationInput,
} from "@/lib/runOfShow/durationInput";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import type { RowLiveStatus } from "@/lib/runOfShow/live";
import { formatDuration } from "@/lib/runOfShow/timing";
import { formatWallClock } from "@/lib/dates";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { cn } from "@/lib/utils";
import { GRID_WIDTH, HANDLE_PX, MENU_PX, PIN_CELL, PIN_EDGE } from "./gridLayout";
import { bandCol } from "./gridKeyboard";
import { ClampedNotes } from "./ClampedNotes";
import { EditableCell } from "./EditableCell";
import { MARK, WithMetric } from "./live/WithMetric";
import { RowMenu } from "./RowMenu";
import { RowArtistsCell } from "./RowArtistsCell";
import type { BookedArtist } from "@/data/runOfShow";

export type GridRowHandlers = {
  onTitle: (rowId: string, title: string) => Promise<unknown>;
  onDuration: (rowId: string, seconds: number) => Promise<unknown>;
  onCell: (rowId: string, key: string, value: string) => Promise<unknown>;
  onInsert: (rowId: string, kind: RunOfShowRowKind) => void;
  onOpenLibrary: (rowId: string) => void;
  /** Checkbox click: toggles the row, or picks the range from the last click with Shift. */
  onPick: (rowId: string, shift: boolean) => void;
  onChangeKind: (rowId: string, kind: RunOfShowRowKind) => void;
  onSetTimed: (rowId: string, timed: boolean) => void;
  onMove: (rowId: string, direction: -1 | 1) => void;
  onDelete: (rowId: string) => void;
  onDragEnd: () => void;
};

type Props = {
  row: RunOfShowViewRow;
  index: number;
  count: number;
  /** Visible columns in display order (resolveColumns), each with its width. */
  columns: DisplayColumn[];
  /** Keys of the focusable columns (navKeys): a cell's keyboard column is its index here. */
  nav: string[];
  /** Name of the Title column, hidden or not, for the band title's aria label. */
  bandLabel: string;
  booked: BookedArtist[];
  bookingFlowOn: boolean;
  atLimit: boolean;
  /** Set only while the sheet is live or paused. Untimed items, sections and notes ignore it. */
  liveStatus?: RowLiveStatus;
  /** 0..1 through the current row's planned length: the width of its fill. */
  progress?: number;
  /** Played length of a done row (sum of its plays), shown under the planned length. */
  actualSeconds?: number | null;
  /** The current row's time left (negative once over), shown under its length. */
  remainingSeconds?: number | null;
  /** While live: the "Show while calling" column, whose cells stop at three lines. */
  liveNotesKey?: string | null;
  /** While live: the row element, so the page can follow the current row. */
  rowRef?: (el: HTMLElement | null) => void;
  /** This row is picked for Save as segment. */
  picked: boolean;
  /** Any row is picked: checkboxes stay shown and dragging is paused. */
  selecting: boolean;
  /** Pinned columns and their left offsets (pinnedLefts); empty pins nothing, the handle included. */
  pinned?: ReadonlyMap<string, number>;
} & GridRowHandlers;

const normalizeDuration = (text: string) => {
  const seconds = parseDurationInput(text);
  return seconds === null ? text : formatDurationInput(seconds);
};
const validateDuration = (text: string) =>
  parseDurationInput(text) === null ? "grid.badDuration" : null;

const NO_PINS: ReadonlyMap<string, number> = new Map();

export function GridRow({
  pinned = NO_PINS,
  row,
  index,
  count,
  columns,
  nav,
  bandLabel,
  booked,
  bookingFlowOn,
  atLimit,
  liveStatus,
  progress = 0,
  actualSeconds = null,
  remainingSeconds = null,
  liveNotesKey = null,
  rowRef,
  picked,
  selecting,
  onTitle,
  onDuration,
  onCell,
  onInsert,
  onOpenLibrary,
  onPick,
  onChangeKind,
  onSetTimed,
  onMove,
  onDelete,
  onDragEnd,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const controls = useDragControls();
  // Reorder.Item keeps the ref it was first rendered with, so a row that becomes current later
  // would never report itself. Give it one stable ref and hand the element to rowRef from an
  // effect whenever rowRef arrives or changes.
  const el = useRef<HTMLElement | null>(null);
  const setEl = useCallback((node: HTMLElement | null) => {
    el.current = node;
  }, []);
  useLayoutEffect(() => {
    if (!rowRef) return;
    rowRef(el.current);
    return () => rowRef(null);
  }, [rowRef]);
  const n = index + 1;
  const isItem = row.kind === "item";
  // Left out of timing: the length stays for reference, dimmed and struck through.
  const untimed = isItem && !row.timed;
  // Linked artists count as content: deleting the row drops those links too.
  const hasContent =
    row.title !== "" ||
    row.artists.length > 0 ||
    Object.values(row.cells).some((v) => v !== "");
  const time = row.startClock !== null ? formatWallClock(row.startClock) : formatDuration(row.offsetSeconds);
  // Only a timed item takes part in the live show (A0): everything else stays as it is.
  const live = isItem && !untimed ? liveStatus : undefined;
  const isDone = live === "done";
  const isCurrent = live === "current";
  const chip =
    live === "current"
      ? t("live.chipNow")
      : live === "next"
        ? t("live.chipNext")
        : null;
  const pinnedEdge = [...pinned.keys()].pop() ?? null;
  const fillPercent =
    live === "current" ? Math.min(1, Math.max(0, progress)) * 100 : null;
  const doneDiff =
    isDone && actualSeconds !== null
      ? actualSeconds - (row.durationSeconds ?? 0)
      : null;

  // Editor only: a row inserted from a library segment, until someone edits it.
  const libraryTag = row.sourceSegmentId ? (
    <div className="px-2 pb-2">
      <StatusPill tone="accent">{t("grid.fromLibrary")}</StatusPill>
    </div>
  ) : null;

  const titleCell = (label: string, col: number) => (
    <>
      <EditableCell
        value={row.title}
        maxLength={RUN_OF_SHOW_LIMITS.titleChars}
        ariaLabel={t("grid.cellLabel", { column: label, n })}
        onCommit={(next) => onTitle(row.id, next)}
        pos={{ row: index, col }}
        className={cn(
          row.kind === "section" && "font-semibold",
          row.kind === "note" && "text-muted-foreground",
        )}
        // The current row's title reads first: one step up and bold, edited at the usual size.
        displayClassName={cn(isCurrent && "text-body font-semibold")}
      />
      {libraryTag}
    </>
  );

  const itemCell = (c: DisplayColumn) => {
    const col = nav.indexOf(c.key);
    switch (c.kind) {
      case "time":
        return (
          // Same box as an EditableCell button (py-1.5, 13px line) so its first line lines up.
          <div className="px-2 py-1.5 text-control">
            <Metric
              size="body"
              className={cn(untimed && "text-muted-foreground")}
            >
              {time}
            </Metric>
          </div>
        );
      case "duration":
        return (
          <>
            <EditableCell
              value={formatDurationInput(row.durationSeconds ?? 0)}
              maxLength={8}
              validate={validateDuration}
              normalize={normalizeDuration}
              ariaLabel={t("grid.cellLabel", { column: c.label, n })}
              onCommit={(next) =>
                onDuration(row.id, parseDurationInput(next) ?? 0)
              }
              pos={{ row: index, col }}
              className="tabular-nums"
              displayClassName={cn(
                untimed && "text-muted-foreground line-through",
              )}
            />
            {doneDiff !== null && actualSeconds !== null && (
              // One line under the planned length: what it took, then over (amber) or early
              // (muted). Running short is not a win to celebrate, an overrun is what to watch.
              <div
                className="truncate px-2 pb-2 text-caption"
                // A narrow Length column cuts the line short: the whole of it on hover.
                title={[
                  formatDuration(actualSeconds),
                  doneDiff > 0
                    ? t("live.overShort", { duration: formatDuration(doneDiff) })
                    : doneDiff < 0
                      ? t("live.early", { duration: formatDuration(doneDiff) })
                      : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <Metric>{formatDuration(actualSeconds)}</Metric>
                {doneDiff !== 0 && " · "}
                {doneDiff > 0 && (
                  <span className={cn("font-medium", TONES.waiting.fg)}>
                    <WithMetric
                      size="inline"
                      text={t("live.overShort", { duration: MARK })}
                      value={formatDuration(doneDiff)}
                    />
                  </span>
                )}
                {doneDiff < 0 && (
                  <span className="text-muted-foreground">
                    <WithMetric
                      size="inline"
                      text={t("live.early", { duration: MARK })}
                      value={formatDuration(doneDiff)}
                    />
                  </span>
                )}
              </div>
            )}
            {isCurrent && remainingSeconds !== null && (
              <div
                className={cn(
                  "whitespace-nowrap px-2 pb-2 text-caption font-semibold",
                  remainingSeconds < 0 ? TONES.risk.fg : "text-accent-700",
                )}
              >
                <WithMetric
                  size="inline"
                  text={t(remainingSeconds < 0 ? "live.overShort" : "live.leftShort", { duration: MARK })}
                  value={formatDuration(Math.abs(remainingSeconds))}
                />
              </div>
            )}
            {untimed && (
              <div className="px-2 pb-2">
                <StatusPill tone="neutral">{t("grid.notTimed")}</StatusPill>
              </div>
            )}
          </>
        );
      case "title":
        return chip ? (
          <div className="flex items-start">
            <div className="min-w-0 flex-1">{titleCell(c.label, col)}</div>
            {/* py-1.5 puts the pill on the title's first line (EditableCell's box). */}
            <div className="flex shrink-0 py-1.5 pr-2">
              <StatusPill tone="accent" dot={live === "current"}>{chip}</StatusPill>
            </div>
          </div>
        ) : (
          titleCell(c.label, col)
        );
      case "artists":
        return (
          // The 28px icon button sits on the cell text line (see the Time cell).
          <div className="px-2 py-0.5 text-control">
            <RowArtistsCell
              rowId={row.id}
              artists={row.artists}
              booked={booked}
              bookingFlowOn={bookingFlowOn}
            />
          </div>
        );
      case "cell":
        if (liveNotesKey === c.key) {
          return (
            <ClampedNotes
              value={row.cells[c.key] ?? ""}
              ariaLabel={t("grid.cellLabel", { column: c.label, n })}
              onCommit={(next) => onCell(row.id, c.key, next)}
              pos={{ row: index, col }}
            />
          );
        }
        return (
          <EditableCell
            value={row.cells[c.key] ?? ""}
            maxLength={RUN_OF_SHOW_LIMITS.cellChars}
            multiline
            ariaLabel={t("grid.cellLabel", { column: c.label, n })}
            onCommit={(next) => onCell(row.id, c.key, next)}
            pos={{ row: index, col }}
          />
        );
    }
  };

  // Sections and notes are full-width bands showing their title, even with Title hidden.
  const body = isItem ? (
    columns.map((c) => (
      <div
        key={c.key}
        role="gridcell"
        data-pinned={pinned.has(c.key) ? "true" : undefined}
        // Positioned so the cell paints above the live fill.
        className={cn(
          "shrink-0",
          fillPercent !== null && "relative",
          pinned.has(c.key) && PIN_CELL,
          c.key === pinnedEdge && PIN_EDGE,
        )}
        style={{ width: c.width, left: pinned.get(c.key) }}
      >
        {itemCell(c)}
      </div>
    ))
  ) : (
    <div role="gridcell" className="min-w-0 flex-1">
      {pinned.size > 0 ? (
        // The band title stays in view while the grid scrolls sideways, as wide as the visible
        // part of the grid (PinnedScroll sets --pin-view) less the handle and row menu.
        <div
          data-band-pinned=""
          className="md:sticky"
          style={{ left: HANDLE_PX, maxWidth: `calc(var(--pin-view, 100%) - ${HANDLE_PX + MENU_PX}px)` }}
        >
          {titleCell(bandLabel, bandCol(nav))}
        </div>
      ) : (
        titleCell(bandLabel, bandCol(nav))
      )}
    </div>
  );

  const rowClass = cn(
    "flex min-w-max items-start border-b border-border",
    row.kind === "section" && "bg-well-tint",
  );

  return (
    <Reorder.Item
      as="div"
      role="row"
      value={row.id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      ref={setEl}
      data-live={liveStatus && (live ?? "passive")}
      aria-selected={selecting ? picked : undefined}
      className={cn(
        rowClass,
        "group relative bg-background",
        row.kind === "section" && "bg-well-tint",
        isDone && "text-muted-foreground",
        // The current row is washed whole, so pinned and scrolling cells read as one band;
        // its progress is the bar along the bottom edge.
        (picked || fillPercent !== null) && "bg-accent-tint",
        // The wash pinned cells paint over their opaque surface, so they carry the row's wash.
        row.kind === "section" && "pin-wash-well",
        (picked || fillPercent !== null) && "pin-wash-accent",
      )}
    >
      {fillPercent !== null && (
        <span
          aria-hidden="true"
          data-live-fill=""
          // Above the pinned cells (z-10), which would hide it otherwise.
          className="pointer-events-none absolute bottom-0 left-0 z-20 h-0.5 bg-primary"
          style={{ width: `${fillPercent}%` }}
        />
      )}
      <div
        role="gridcell"
        className={cn(
          GRID_WIDTH.handle,
          "flex shrink-0 items-start justify-end gap-0.5 py-1 pl-1",
          fillPercent !== null && "relative",
          pinned.size > 0 && PIN_CELL,
        )}
        style={pinned.size > 0 ? { left: 0 } : undefined}
      >
        {/* Top-aligned like every cell's text: a pinned gutter stretches to the row's height.
            Shown on hover or focus, always once a row is picked, always on touch. */}
        <Checkbox
          checked={picked}
          aria-label={
            row.title.trim() !== ""
              ? t("library.pickRow", { title: row.title })
              : t("library.pickRowNumber", { n })
          }
          // onClick, not onCheckedChange: only the click carries Shift for a range.
          onClick={(e) => {
            e.preventDefault();
            onPick(row.id, e.shiftKey);
          }}
          className={cn(
            "opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
            selecting && "opacity-100",
          )}
        />
        {/* While rows are picked a click must never move one: the handle is paused. */}
        <button
          type="button"
          aria-label={t("grid.dragHandle", { n })}
          disabled={selecting}
          onPointerDown={(e) => {
            if (!selecting) controls.start(e);
          }}
          className={cn(
            "cursor-grab touch-none rounded-field p-1 text-muted-foreground hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            selecting && "invisible",
          )}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </div>
      {body}
      <div
        role="gridcell"
        className={cn(
          GRID_WIDTH.menu,
          "ml-auto shrink-0",
          fillPercent !== null && "relative",
        )}
      >
        <RowMenu
          rowNumber={n}
          kind={row.kind}
          timed={row.timed}
          isFirst={index === 0}
          isLast={index === count - 1}
          atLimit={atLimit}
          hasContent={hasContent}
          onInsert={(kind) => onInsert(row.id, kind)}
          onOpenLibrary={() => onOpenLibrary(row.id)}
          onChangeKind={(kind) => onChangeKind(row.id, kind)}
          onSetTimed={(timed) => onSetTimed(row.id, timed)}
          onMove={(d) => onMove(row.id, d)}
          onDelete={() => onDelete(row.id)}
        />
      </div>
    </Reorder.Item>
  );
}
