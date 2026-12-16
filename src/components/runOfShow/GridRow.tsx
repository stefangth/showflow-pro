import { Reorder, useDragControls } from "framer-motion";
import { useTranslation } from "react-i18next";
import { GripVertical } from "lucide-react";
import { Metric } from "@/components/ui/metric";
import { StatusPill } from "@/components/ui/status-pill";
import type { RunOfShowColumn, RunOfShowRowKind } from "@/data/runOfShow";
import {
  formatDurationInput,
  parseDurationInput,
} from "@/lib/runOfShow/durationInput";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import { formatDuration } from "@/lib/runOfShow/timing";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { cn } from "@/lib/utils";
import { GRID_WIDTH } from "./gridLayout";
import { EditableCell } from "./EditableCell";
import { RowMenu } from "./RowMenu";
import { RowArtistsCell } from "./RowArtistsCell";
import type { BookedArtist } from "@/data/runOfShow";

export type GridRowHandlers = {
  onTitle: (rowId: string, title: string) => Promise<unknown>;
  onDuration: (rowId: string, seconds: number) => Promise<unknown>;
  onCell: (rowId: string, key: string, value: string) => Promise<unknown>;
  onInsert: (rowId: string, kind: RunOfShowRowKind) => void;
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
  columns: RunOfShowColumn[];
  showArtists: boolean;
  booked: BookedArtist[];
  bookingFlowOn: boolean;
  atLimit: boolean;
} & GridRowHandlers;

const normalizeDuration = (text: string) => {
  const seconds = parseDurationInput(text);
  return seconds === null ? text : formatDurationInput(seconds);
};
const validateDuration = (text: string) =>
  parseDurationInput(text) === null ? "grid.badDuration" : null;

export function GridRow({
  row,
  index,
  count,
  columns,
  showArtists,
  booked,
  bookingFlowOn,
  atLimit,
  onTitle,
  onDuration,
  onCell,
  onInsert,
  onChangeKind,
  onSetTimed,
  onMove,
  onDelete,
  onDragEnd,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const controls = useDragControls();
  const n = index + 1;
  const isItem = row.kind === "item";
  // Left out of timing: the length stays for reference, dimmed and struck through.
  const untimed = isItem && !row.timed;
  // Linked artists count as content: deleting the row drops those links too.
  const hasContent =
    row.title !== "" ||
    row.artists.length > 0 ||
    Object.values(row.cells).some((v) => v !== "");
  const time = row.startClock ?? formatDuration(row.offsetSeconds);

  const titleCell = (
    <EditableCell
      value={row.title}
      maxLength={RUN_OF_SHOW_LIMITS.titleChars}
      ariaLabel={t("grid.titleLabel", { n })}
      onCommit={(next) => onTitle(row.id, next)}
      pos={{ row: index, col: 1 }}
      className={cn(
        row.kind === "section" && "font-semibold",
        row.kind === "note" && "text-muted-foreground",
      )}
    />
  );

  const body = (
    <>
      {isItem && (
        <>
          <div
            role="gridcell"
            className={cn(GRID_WIDTH.time, "shrink-0 px-2 py-2")}
          >
            <Metric
              size="body"
              className={cn(untimed && "text-muted-foreground")}
            >
              {time}
            </Metric>
          </div>
          <div role="gridcell" className={cn(GRID_WIDTH.duration, "shrink-0")}>
            <EditableCell
              value={formatDurationInput(row.durationSeconds ?? 0)}
              maxLength={8}
              validate={validateDuration}
              normalize={normalizeDuration}
              ariaLabel={t("grid.durationLabel", { n })}
              onCommit={(next) =>
                onDuration(row.id, parseDurationInput(next) ?? 0)
              }
              pos={{ row: index, col: 0 }}
              className="tabular-nums"
              displayClassName={cn(
                untimed && "text-muted-foreground line-through",
              )}
            />
            {untimed && (
              <div className="px-2 pb-2">
                <StatusPill tone="neutral">{t("grid.notTimed")}</StatusPill>
              </div>
            )}
          </div>
        </>
      )}
      <div
        role="gridcell"
        className={cn(
          isItem ? cn(GRID_WIDTH.title, "shrink-0") : "min-w-0 flex-1",
        )}
      >
        {titleCell}
      </div>
      {isItem && showArtists && (
        <div
          role="gridcell"
          className={cn(GRID_WIDTH.artists, "shrink-0 px-2 py-2 text-control")}
        >
          <RowArtistsCell
            rowId={row.id}
            artists={row.artists}
            booked={booked}
            bookingFlowOn={bookingFlowOn}
          />
        </div>
      )}
      {isItem &&
        columns.map((c, i) => (
          <div
            key={c.key}
            role="gridcell"
            className="shrink-0"
            style={{ width: c.width }}
          >
            <EditableCell
              value={row.cells[c.key] ?? ""}
              maxLength={RUN_OF_SHOW_LIMITS.cellChars}
              multiline
              ariaLabel={t("grid.cellLabel", { column: c.label, n })}
              onCommit={(next) => onCell(row.id, c.key, next)}
              pos={{ row: index, col: 2 + i }}
            />
          </div>
        ))}
    </>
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
      className={cn(
        rowClass,
        "relative bg-background",
        row.kind === "section" && "bg-well-tint",
      )}
    >
      <div
        role="gridcell"
        className={cn(GRID_WIDTH.handle, "flex shrink-0 justify-center py-2")}
      >
        <button
          type="button"
          aria-label={t("grid.dragHandle", { n })}
          onPointerDown={(e) => controls.start(e)}
          className="cursor-grab touch-none rounded-field p-1 text-muted-foreground hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </div>
      {body}
      <div role="gridcell" className={cn(GRID_WIDTH.menu, "ml-auto shrink-0")}>
        <RowMenu
          rowNumber={n}
          kind={row.kind}
          timed={row.timed}
          isFirst={index === 0}
          isLast={index === count - 1}
          atLimit={atLimit}
          hasContent={hasContent}
          onInsert={(kind) => onInsert(row.id, kind)}
          onChangeKind={(kind) => onChangeKind(row.id, kind)}
          onSetTimed={(timed) => onSetTimed(row.id, timed)}
          onMove={(d) => onMove(row.id, d)}
          onDelete={() => onDelete(row.id)}
        />
      </div>
    </Reorder.Item>
  );
}
