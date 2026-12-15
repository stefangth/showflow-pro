import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import i18n from "@/i18n";
import { runOfShowErrorKey } from "@/lib/runOfShow/errors";
import type { RunOfShowRowWithArtists } from "@/data/runOfShow";
import { Reorder } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { useFeature } from "@/hooks/useEntitlements";
import type { BookedArtist } from "@/data/runOfShow";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
  RunOfShowColumn,
  RunOfShowRowKind,
  RunOfShowSheet,
} from "@/data/runOfShow";
import {
  useAddRunOfShowColumn,
  useDeleteRunOfShowRow,
  useMoveRunOfShowColumn,
  useRemoveRunOfShowColumn,
  useUpdateRunOfShowColumn,
  useInsertRunOfShowRow,
  useReorderRunOfShowRows,
  useSetRunOfShowCell,
  useSetRunOfShowRowDuration,
  useSetRunOfShowRowKind,
  useUpdateRunOfShowRow,
} from "@/hooks/useRunOfShow";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import {
  visibleColumns,
  type RunOfShowViewRow,
} from "@/lib/runOfShow/viewModel";
import { cn } from "@/lib/utils";
import { ColumnMenu, ColumnsMenu } from "./ColumnMenu";
import { ColumnResizeHandle } from "./ColumnResizeHandle";
import { GridRow } from "./GridRow";
import { GRID_WIDTH } from "./gridLayout";
import { nextCell, type CellKey } from "./gridKeyboard";
import { sameOrder, takeDragOrder } from "./dragOrder";

const NO_BOOKED: BookedArtist[] = [];

type Props = {
  sheet: Pick<RunOfShowSheet, "id" | "show_date_id">;
  view: { rows: RunOfShowViewRow[] };
  /** Department columns. Hidden ones are skipped. */
  columns: RunOfShowColumn[];
  showArtists?: boolean;
  /** Booked artists of the date, for the row artist picker. */
  booked?: BookedArtist[];
};

/**
 * The run of show sheet as an editable grid: inline edits, keyboard movement, a row menu and
 * drag reorder. Every edit is its own mutation; the sheet refetches, nothing is optimistic.
 * Editors only: readers get RunOfShowReadTable. Column edits (add, move, remove) each touch
 * one key server-side, so a stale column list on this client never drops another editor's
 * column.
 */
export function RunOfShowGrid({
  sheet,
  view,
  columns,
  showArtists = true,
  booked = NO_BOOKED,
}: Props) {
  const { t } = useTranslation("runOfShow");
  // A column being dragged shows its live width until the saved width arrives (or the save fails).
  const [resizing, setResizing] = useState<{
    key: string;
    base: number;
    width: number;
  } | null>(null);
  // Drop the override once the saved width moved off its base (saved, changed elsewhere, or
  // the column is gone), so a stale override can never come back.
  if (
    resizing &&
    columns.find((c) => c.key === resizing.key)?.width !== resizing.base
  ) {
    setResizing(null);
  }
  const cols = visibleColumns(columns).map((c) =>
    resizing && resizing.key === c.key && resizing.base === c.width
      ? { ...c, width: resizing.width }
      : c,
  );
  const hiddenCols = columns.filter((c) => !c.visible);
  const columnsAtLimit = columns.length >= RUN_OF_SHOW_LIMITS.columns;
  const rows = view.rows;
  const count = rows.length;
  const atLimit = count >= RUN_OF_SHOW_LIMITS.rows;

  const qc = useQueryClient();
  // Last item duration per row, so item to section and back keeps it. Session only.
  const lastItemSeconds = useRef(new Map<string, number>());
  const bookingFlowOn = useFeature("booking_flow");
  const insert = useInsertRunOfShowRow();
  const update = useUpdateRunOfShowRow();
  const setDuration = useSetRunOfShowRowDuration();
  const setKind = useSetRunOfShowRowKind();
  const setCell = useSetRunOfShowCell();
  const remove = useDeleteRunOfShowRow();
  const reorder = useReorderRunOfShowRows();
  const updateColumn = useUpdateRunOfShowColumn();
  const addColumn = useAddRunOfShowColumn();
  const moveColumn = useMoveRunOfShowColumn();
  const removeColumn = useRemoveRunOfShowColumn();

  // The three row RPCs answer "forbidden" for a deleted row too. Refetch the sheet and say
  // which it was. Other errors were already toasted by the hook.
  const explainForbidden = async (e: unknown, rowId: string) => {
    if (runOfShowErrorKey(e) !== "errors.forbidden") return;
    const key = ["run-of-show", "date", sheet.show_date_id];
    try {
      await qc.refetchQueries({ queryKey: key });
    } catch {
      // a failed refetch leaves the cache as it was: fall through to the plain message
    }
    const data = qc.getQueryData<{ rows: RunOfShowRowWithArtists[] } | null>(key);
    const gone = !!data && !data.rows.some((r) => r.id === rowId);
    toast.error(i18n.t(gone ? "runOfShow:errors.rowGone" : "runOfShow:errors.forbidden"));
  };

  const patchColumn = (
    key: string,
    patch: Partial<Omit<RunOfShowColumn, "key">>,
    options?: { onError?: () => void; onSuccess?: () => void },
  ) => updateColumn.mutate({ sheetId: sheet.id, key, patch }, options);

  // A dragged order is shown until the server order changes (after the refetch, or a failure).
  const serverIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const idsKey = serverIds.join("|");
  const [seenKey, setSeenKey] = useState(idsKey);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const dragRef = useRef<string[] | null>(null);
  if (idsKey !== seenKey) {
    setSeenKey(idsKey);
    setDragOrder(null);
  }
  const order = dragOrder ?? serverIds;
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const ordered = [
    ...order.filter((id) => byId.has(id)),
    ...serverIds.filter((id) => !order.includes(id)),
  ].map((id, i) => ({ row: byId.get(id)!, index: i }));

  const insertAfter = (afterRowId: string | null, kind: RunOfShowRowKind) => {
    if (atLimit) return;
    if (kind === "item") {
      insert.mutate({
        sheetId: sheet.id,
        afterRowId,
        kind,
        durationSeconds: RUN_OF_SHOW_LIMITS.defaultItemSeconds,
      });
    } else {
      insert.mutate({ sheetId: sheet.id, afterRowId, kind });
    }
  };

  const persistOrder = (ids: string[]) => {
    if (sameOrder(ids, serverIds)) return;
    reorder.mutate(
      { sheetId: sheet.id, rowIds: ids },
      {
        onError: () => {
          dragRef.current = null;
          setDragOrder(null);
        },
      },
    );
  };

  const handlers = {
    onTitle: (rowId: string, title: string) =>
      update.mutateAsync({ rowId, patch: { title } }),
    onDuration: (rowId: string, durationSeconds: number) =>
      setDuration.mutateAsync(
        { rowId, durationSeconds },
        { onError: (e) => explainForbidden(e, rowId) },
      ),
    onCell: (rowId: string, key: string, value: string) =>
      setCell.mutateAsync(
        { rowId, key, value: value === "" ? null : value },
        { onError: (e) => explainForbidden(e, rowId) },
      ),
    onInsert: (rowId: string, kind: RunOfShowRowKind) =>
      insertAfter(rowId, kind),
    onChangeKind: (rowId: string, kind: RunOfShowRowKind) => {
      const onError = (e: unknown) => explainForbidden(e, rowId);
      const current = byId.get(rowId);
      if (kind === "item") {
        setKind.mutate(
          {
            rowId,
            kind,
            durationSeconds:
              lastItemSeconds.current.get(rowId) ??
              RUN_OF_SHOW_LIMITS.defaultItemSeconds,
          },
          { onError },
        );
      } else {
        if (current?.kind === "item" && current.durationSeconds != null) {
          lastItemSeconds.current.set(rowId, current.durationSeconds);
        }
        setKind.mutate({ rowId, kind }, { onError });
      }
    },
    onMove: (rowId: string, direction: -1 | 1) => {
      const i = serverIds.indexOf(rowId);
      const j = i + direction;
      if (i < 0 || j < 0 || j >= serverIds.length) return;
      const next = [...serverIds];
      [next[i], next[j]] = [next[j], next[i]];
      persistOrder(next);
    },
    onDelete: (rowId: string) => remove.mutate({ rowId }),
    onDragEnd: () => {
      const ids = takeDragOrder(dragRef);
      if (ids) persistOrder(ids);
    },
  };

  // Arrow keys and Tab move between cells. Editing inputs keep their own arrows (caret).
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const row = target.dataset.cellRow;
    const col = target.dataset.cellCol;
    if (row === undefined || col === undefined) return;
    const editing = target.tagName !== "BUTTON";
    let key: CellKey | null = null;
    if (e.key === "Tab") key = e.shiftKey ? "ShiftTab" : "Tab";
    else if (!editing && (e.key === "ArrowUp" || e.key === "ArrowDown"))
      key = e.key;
    if (!key) return;

    const size = { rows: count, cols: 2 + cols.length };
    const from = { row: Number(row), col: Number(col) };
    let pos = from;
    // Section and note rows only have a title cell: keep stepping until a cell exists.
    for (let guard = 0; guard < size.rows * size.cols; guard++) {
      const step = nextCell(pos, key, size);
      if (step.row === pos.row && step.col === pos.col) return;
      pos = step;
      const el = e.currentTarget.querySelector<HTMLElement>(
        `[data-cell-row="${pos.row}"][data-cell-col="${pos.col}"]`,
      );
      if (el) {
        e.preventDefault();
        el.focus();
        return;
      }
    }
  };

  const header = (
    <div
      role="row"
      className="flex min-w-max border-b border-border bg-well-tint"
    >
      <div role="columnheader" className={cn(GRID_WIDTH.handle, "shrink-0")} />
      <div
        role="columnheader"
        className={cn(GRID_WIDTH.time, "shrink-0 px-2 py-2")}
      >
        <Eyebrow>{t("columns.time")}</Eyebrow>
      </div>
      <div
        role="columnheader"
        className={cn(GRID_WIDTH.duration, "shrink-0 px-2 py-2")}
      >
        <Eyebrow>{t("columns.duration")}</Eyebrow>
      </div>
      <div
        role="columnheader"
        className={cn(GRID_WIDTH.title, "shrink-0 px-2 py-2")}
      >
        <Eyebrow>{t("columns.title")}</Eyebrow>
      </div>
      {showArtists && (
        <div
          role="columnheader"
          className={cn(GRID_WIDTH.artists, "shrink-0 px-2 py-2")}
        >
          <Eyebrow>{t("columns.artists")}</Eyebrow>
        </div>
      )}
      {cols.map((c, i) => (
        <div
          key={c.key}
          role="columnheader"
          className="relative flex shrink-0 items-center justify-between gap-1 px-2 py-2"
          style={{ width: c.width }}
        >
          <Eyebrow className="min-w-0 truncate">{c.label}</Eyebrow>
          <ColumnMenu
            label={c.label}
            isFirst={i === 0}
            isLast={i === cols.length - 1}
            onRename={(label) => patchColumn(c.key, { label })}
            onHide={() => patchColumn(c.key, { visible: false })}
            onMove={(dir) =>
              moveColumn.mutate({ sheetId: sheet.id, key: c.key, dir })
            }
            // Destructive: remove_run_of_show_column deletes this column's key from every
            // row's cells, so its text is gone for good. Hide is the safe option.
            onRemove={() =>
              removeColumn.mutate({ sheetId: sheet.id, key: c.key })
            }
          />
          <ColumnResizeHandle
            label={t("columns.resize", { column: c.label })}
            width={c.width}
            onPreview={(width) =>
              setResizing({
                key: c.key,
                base: columns.find((x) => x.key === c.key)?.width ?? c.width,
                width,
              })
            }
            onCommit={(width) => {
              const base =
                columns.find((x) => x.key === c.key)?.width ?? c.width;
              setResizing((r) =>
                r && r.key === c.key
                  ? { ...r, width }
                  : { key: c.key, base, width },
              );
              patchColumn(
                c.key,
                { width },
                {
                  onError: () => setResizing(null),
                  // An unchanged width never moves off its base, so clear it here.
                  onSuccess: () =>
                    setResizing((r) =>
                      r && r.key === c.key && r.width === r.base ? null : r,
                    ),
                },
              );
            }}
          />
        </div>
      ))}
      <div
        role="columnheader"
        className={cn(GRID_WIDTH.menu, "ml-auto shrink-0")}
      />
    </div>
  );

  const rowProps = (row: RunOfShowViewRow, index: number) => ({
    row,
    index,
    count,
    columns: cols,
    showArtists,
    booked,
    bookingFlowOn,
    atLimit,
    ...handlers,
  });

  const addButton = (
    <Button
      variant="outline"
      size="sm"
      disabled={atLimit}
      onClick={() =>
        insertAfter(rows.length > 0 ? rows[rows.length - 1].id : null, "item")
      }
    >
      <Plus className="mr-1 h-4 w-4" />
      {t("grid.addRow")}
    </Button>
  );

  return (
    <div className="min-w-0">
      <div
        role="grid"
        aria-label={t("grid.label")}
        onKeyDown={onKeyDown}
        className="min-w-max"
      >
        {header}
        <Reorder.Group
          as="div"
          axis="y"
          role="rowgroup"
          values={order}
          onPointerDownCapture={() => {
            dragRef.current = null;
          }}
          onReorder={(ids) => {
            dragRef.current = ids;
            setDragOrder(ids);
          }}
        >
          {ordered.map(({ row, index }) => (
            <GridRow key={row.id} {...rowProps(row, index)} />
          ))}
        </Reorder.Group>
      </div>
      {count === 0 && (
        <p className="m-0 px-2 py-4 text-control text-muted-foreground">
          {t("grid.emptyRows")}
        </p>
      )}
      <div className="flex items-center gap-2 px-2 py-3">
        {atLimit ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex" tabIndex={0}>
                {addButton}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {t("grid.rowLimit", { max: RUN_OF_SHOW_LIMITS.rows })}
            </TooltipContent>
          </Tooltip>
        ) : (
          addButton
        )}
        <ColumnsMenu
          hidden={hiddenCols}
          atLimit={columnsAtLimit}
          onAdd={(label) => addColumn.mutate({ sheetId: sheet.id, label })}
          onShow={(key) => patchColumn(key, { visible: true })}
        />
      </div>
    </div>
  );
}
