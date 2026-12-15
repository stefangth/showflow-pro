import { useMemo, useRef, useState } from "react";
import { Reorder } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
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
  useDeleteRunOfShowRow,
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
import { GridRow } from "./GridRow";
import { GRID_WIDTH } from "./gridLayout";
import { nextCell, type CellKey } from "./gridKeyboard";
import { sameOrder, takeDragOrder } from "./dragOrder";

type Props = {
  sheet: Pick<RunOfShowSheet, "id">;
  view: { rows: RunOfShowViewRow[] };
  /** Department columns. Hidden ones are skipped. */
  columns: RunOfShowColumn[];
  readOnly: boolean;
  showArtists?: boolean;
};


/**
 * The run of show sheet as an editable grid: inline edits, keyboard movement, a row menu and
 * drag reorder. Every edit is its own mutation; the sheet refetches, nothing is optimistic.
 * Read only renders plain text with no controls.
 */
export function RunOfShowGrid({
  sheet,
  view,
  columns,
  readOnly,
  showArtists = true,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const cols = visibleColumns(columns);
  const rows = view.rows;
  const count = rows.length;
  const atLimit = count >= RUN_OF_SHOW_LIMITS.rows;

  const insert = useInsertRunOfShowRow();
  const update = useUpdateRunOfShowRow();
  const setDuration = useSetRunOfShowRowDuration();
  const setKind = useSetRunOfShowRowKind();
  const setCell = useSetRunOfShowCell();
  const remove = useDeleteRunOfShowRow();
  const reorder = useReorderRunOfShowRows();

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
      setDuration.mutateAsync({ rowId, durationSeconds }),
    onCell: (rowId: string, key: string, value: string) =>
      setCell.mutateAsync({ rowId, key, value: value === "" ? null : value }),
    onInsert: (rowId: string, kind: RunOfShowRowKind) =>
      insertAfter(rowId, kind),
    onChangeKind: (rowId: string, kind: RunOfShowRowKind) => {
      if (kind === "item") {
        setKind.mutate({
          rowId,
          kind,
          durationSeconds: RUN_OF_SHOW_LIMITS.defaultItemSeconds,
        });
      } else {
        setKind.mutate({ rowId, kind });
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
      {!readOnly && (
        <div
          role="columnheader"
          className={cn(GRID_WIDTH.handle, "shrink-0")}
        />
      )}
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
      {cols.map((c) => (
        <div
          key={c.key}
          role="columnheader"
          className="shrink-0 px-2 py-2"
          style={{ width: c.width }}
        >
          <Eyebrow>{c.label}</Eyebrow>
        </div>
      ))}
      {!readOnly && (
        <div
          role="columnheader"
          className={cn(GRID_WIDTH.menu, "ml-auto shrink-0")}
        />
      )}
    </div>
  );

  const rowProps = (row: RunOfShowViewRow, index: number) => ({
    row,
    index,
    count,
    columns: cols,
    showArtists,
    readOnly,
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
        {readOnly ? (
          <div role="rowgroup">
            {rows.map((row, i) => (
              <GridRow key={row.id} {...rowProps(row, i)} />
            ))}
          </div>
        ) : (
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
        )}
      </div>
      {count === 0 && (
        <p className="m-0 px-2 py-4 text-control text-muted-foreground">
          {t("grid.emptyRows")}
        </p>
      )}
      {!readOnly && (
        <div className="px-2 py-3">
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
        </div>
      )}
    </div>
  );
}
