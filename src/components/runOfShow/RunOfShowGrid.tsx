import { useMemo, useRef, useState } from "react";
import { Reorder } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { useFeature } from "@/hooks/useEntitlements";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { useBuiltinColumnLabels } from "@/hooks/useBuiltinColumnLabels";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
  BookedArtist,
  RunOfShowColumn,
  RunOfShowRowKind,
  RunOfShowSheet,
} from "@/data/runOfShow";
import {
  useAddRunOfShowColumn,
  useDeleteRunOfShowRow,
  useMoveRunOfShowColumn,
  useRemoveRunOfShowColumn,
  useSetRunOfShowLiveNotesColumn,
  useUpdateRunOfShowBuiltinColumn,
  useUpdateRunOfShowColumn,
  useInsertRunOfShowRow,
  useReorderRunOfShowRows,
  useSetRunOfShowCell,
  useSetRunOfShowRowDuration,
  useSetRunOfShowRowKind,
  useSetRunOfShowRowTimed,
  useUpdateRunOfShowRow,
} from "@/hooks/useRunOfShow";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import {
  allColumns,
  canHide,
  moveKey,
  type DisplayColumn,
} from "@/lib/runOfShow/columns";
import type { RowLiveStatus } from "@/lib/runOfShow/live";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { cn } from "@/lib/utils";
import { ColumnMenu, ColumnsMenu } from "./ColumnMenu";
import { ColumnResizeHandle } from "./ColumnResizeHandle";
import { GridRow } from "./GridRow";
import { GRID_WIDTH, HANDLE_PX, PIN_CELL, PIN_EDGE } from "./gridLayout";
import { pinnedLefts } from "@/lib/runOfShow/pinnedColumns";
import { PinnedScroll } from "./PinnedScroll";
import { navKeys, nextCell, type CellKey } from "./gridKeyboard";
import { sameOrder, takeDragOrder } from "./dragOrder";
import { LibraryPanel, type LibraryAnchor } from "./library/LibraryPanel";
import { SaveSegmentDialog } from "./library/SaveSegmentDialog";
import { SelectionBar } from "./library/SelectionBar";
import { useRowSelection } from "./library/useRowSelection";

const NO_BOOKED: BookedArtist[] = [];

type Props = {
  /** `builtin_columns` and `column_order` set the built-ins and the order of every column. */
  sheet: Pick<
    RunOfShowSheet,
    "id" | "show_date_id" | "builtin_columns" | "column_order" | "live_notes_column"
  >;
  view: { rows: RunOfShowViewRow[] };
  /** Department columns. Hidden ones are skipped. */
  columns: RunOfShowColumn[];
  showArtists?: boolean;
  /** Booked artists of the date, for the row artist picker. */
  booked?: BookedArtist[];
  /** Length of a new item row (Settings > Run of show > New rows). */
  defaultItemSeconds?: number;
  /**
   * While the sheet is live or paused: each row's live status (rowLiveStatuses), how far the
   * current row is through its planned length (0..1), and each played row's actual length in
   * seconds (actualSeconds). Without it the grid renders no live marks.
   */
  live?: {
    statuses: Map<string, RowLiveStatus>;
    progress: number;
    actual: Map<string, number>;
    /** Seconds left on the current row (negative when it runs over). */
    remaining?: number | null;
    /** The "Show while calling" column: clamped to three lines on the current row. */
    notesKey?: string | null;
    /** Follow ref for the current row, so the page can keep it in view. */
    currentRef?: (el: HTMLElement | null) => void;
  };
};

/**
 * The run of show sheet as an editable grid: inline edits, keyboard movement, a row menu and
 * drag reorder. Every edit is its own mutation; the sheet refetches, nothing is optimistic.
 * Editors only: readers get RunOfShowReadTable. Built-in (Time, Length, Title, Artists) and
 * department columns share one display order (resolveColumns); the row drag handle stays far
 * left whatever it is. Column edits (add, move, remove) each touch one key server-side, so a
 * stale column list on this client never drops another editor's column.
 */
export function RunOfShowGrid({
  sheet,
  view,
  columns,
  showArtists = true,
  booked = NO_BOOKED,
  defaultItemSeconds = RUN_OF_SHOW_LIMITS.defaultItemSeconds,
  live,
}: Props) {
  const { t } = useTranslation("runOfShow");
  // A column being dragged shows its live width until the saved width arrives (or the save fails).
  const [resizing, setResizing] = useState<{
    key: string;
    base: number;
    width: number;
  } | null>(null);
  const labels = useBuiltinColumnLabels();
  // Every column in display order, hidden ones included (menus); widths as saved.
  const all = allColumns(
    {
      columns,
      builtin_columns: sheet.builtin_columns,
      column_order: sheet.column_order,
    },
    labels,
    showArtists,
  );
  const savedWidth = (key: string) => all.find((c) => c.key === key)?.width;
  // Drop the override once the saved width moved off its base (saved, changed elsewhere, or
  // the column is gone), so a stale override can never come back.
  if (resizing && savedWidth(resizing.key) !== resizing.base) {
    setResizing(null);
  }
  const cols = all
    .filter((c) => c.visible)
    .map((c) =>
      resizing && resizing.key === c.key && resizing.base === c.width
        ? { ...c, width: resizing.width }
        : c,
    );
  const nav = navKeys(cols);
  const pinned = pinnedLefts(cols, HANDLE_PX);
  const pinnedEdge = [...pinned.keys()].pop() ?? null;
  const titleLabel = all.find((c) => c.kind === "title")?.label ?? labels.title;
  const hiddenCols = all.filter((c) => !c.visible);
  // The limit counts department columns only.
  const columnsAtLimit = columns.length >= RUN_OF_SHOW_LIMITS.columns;
  const rows = view.rows;
  const count = rows.length;
  const atLimit = count >= RUN_OF_SHOW_LIMITS.rows;

  // Last item duration per row, so item to section and back keeps it. Session only.
  const lastItemSeconds = useRef(new Map<string, number>());
  const bookingFlowOn = useFeature("booking_flow");
  const insert = useInsertRunOfShowRow();
  const update = useUpdateRunOfShowRow();
  const setDuration = useSetRunOfShowRowDuration(sheet.show_date_id);
  const setKind = useSetRunOfShowRowKind(sheet.show_date_id);
  const setTimed = useSetRunOfShowRowTimed(sheet.show_date_id);
  const setCell = useSetRunOfShowCell(sheet.show_date_id);
  const remove = useDeleteRunOfShowRow();
  const reorder = useReorderRunOfShowRows();
  const updateColumn = useUpdateRunOfShowColumn();
  const updateBuiltin = useUpdateRunOfShowBuiltinColumn();
  const addColumn = useAddRunOfShowColumn();
  const moveColumn = useMoveRunOfShowColumn();
  const removeColumn = useRemoveRunOfShowColumn();
  const setLiveNotes = useSetRunOfShowLiveNotesColumn();

  // One dispatcher: built-ins and department columns are stored apart. A null label resets
  // a built-in to its default name.
  const patchColumn = (
    col: DisplayColumn,
    patch: { label?: string | null; width?: number; visible?: boolean },
    options?: { onError?: () => void; onSuccess?: () => void },
  ) => {
    if (col.kind === "cell") {
      const { label, ...rest } = patch;
      updateColumn.mutate(
        {
          sheetId: sheet.id,
          key: col.key,
          patch: label == null ? rest : { ...rest, label },
        },
        options,
      );
    } else {
      updateBuiltin.mutate(
        { sheetId: sheet.id, key: col.kind, patch },
        options,
      );
    }
  };
  const atDisplayEnd = (key: string, dir: -1 | 1) =>
    moveKey(all, key, dir).every((k, i) => k === all[i].key);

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

  // Rows picked for Save as segment, page-local. A refetch prunes rows that are gone.
  const selection = useRowSelection(serverIds);
  const selecting = selection.count > 0;
  const pickedRows = selection.ordered.map((id) => ({
    row: byId.get(id)!,
    n: serverIds.indexOf(id) + 1,
  }));
  const [saveOpen, setSaveOpen] = useState(false);
  const [libraryAnchor, setLibraryAnchor] = useState<LibraryAnchor | null>(
    null,
  );

  const insertAfter = (afterRowId: string | null, kind: RunOfShowRowKind) => {
    if (atLimit) return;
    if (kind === "item") {
      insert.mutate({
        sheetId: sheet.id,
        afterRowId,
        kind,
        durationSeconds: defaultItemSeconds,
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
    onOpenLibrary: (rowId: string) => {
      const row = byId.get(rowId);
      if (!row) return;
      setLibraryAnchor({
        rowId,
        title: row.title,
        n: serverIds.indexOf(rowId) + 1,
      });
    },
    onPick: (rowId: string, shift: boolean) => selection.click(rowId, shift),
    onChangeKind: (rowId: string, kind: RunOfShowRowKind) => {
      const current = byId.get(rowId);
      if (kind === "item") {
        setKind.mutate({
          rowId,
          kind,
          durationSeconds:
            lastItemSeconds.current.get(rowId) ?? defaultItemSeconds,
        });
      } else {
        if (current?.kind === "item" && current.durationSeconds != null) {
          lastItemSeconds.current.set(rowId, current.durationSeconds);
        }
        setKind.mutate({ rowId, kind });
      }
    },
    onSetTimed: (rowId: string, timed: boolean) =>
      setTimed.mutate({ rowId, timed }),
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
    // Escape clears the picked rows. Not while a cell is being edited (Escape cancels the
    // edit) and not from a portalled menu or dialog: React bubbles those here too, but they
    // are outside the grid in the DOM.
    if (e.key === "Escape") {
      if (
        selecting &&
        !e.defaultPrevented &&
        e.currentTarget.contains(target) &&
        target.tagName !== "INPUT" &&
        target.tagName !== "TEXTAREA"
      ) {
        selection.clear();
      }
      return;
    }
    const row = target.dataset.cellRow;
    const col = target.dataset.cellCol;
    if (row === undefined || col === undefined) return;
    const editing = target.tagName !== "BUTTON";
    let key: CellKey | null = null;
    if (e.key === "Tab") key = e.shiftKey ? "ShiftTab" : "Tab";
    else if (!editing && (e.key === "ArrowUp" || e.key === "ArrowDown"))
      key = e.key;
    if (!key) return;

    // Columns are counted in focusable display order, so hidden ones are skipped.
    const size = { rows: count, cols: Math.max(1, nav.length) };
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

  const menuProps = (c: DisplayColumn) => ({
    label: c.label,
    isFirst: atDisplayEnd(c.key, -1),
    isLast: atDisplayEnd(c.key, 1),
    canHide: canHide(all, c.key),
    onRename: (label: string) => patchColumn(c, { label }),
    onHide: () => patchColumn(c, { visible: false }),
    onMove: (dir: -1 | 1) =>
      moveColumn.mutate({ sheetId: sheet.id, key: c.key, dir }),
  });

  const header = (
    <div
      role="row"
      className="pin-wash-well flex min-w-max border-b border-border bg-well-tint"
    >
      <div
        role="columnheader"
        className={cn(GRID_WIDTH.handle, "shrink-0", pinned.size > 0 && PIN_CELL)}
        style={pinned.size > 0 ? { left: 0 } : undefined}
      />
      {cols.map((c) => (
        <div
          key={c.key}
          role="columnheader"
          data-pinned={pinned.has(c.key) ? "true" : undefined}
          className={cn(
            "group/col relative flex shrink-0 items-center px-2 py-2",
            pinned.has(c.key) && PIN_CELL,
            c.key === pinnedEdge && PIN_EDGE,
          )}
          style={{ width: c.width, left: pinned.get(c.key) }}
        >
          <Eyebrow className="min-w-0 truncate">{c.label}</Eyebrow>
          {/* The menu arrow shows on hover or focus, over the label's right edge, so a label
              at its default width is never cut short by it. Always shown on touch. */}
          <div
            data-column-menu=""
            className="pin-surface pin-wash-well absolute inset-y-0 right-2 my-auto flex h-fit items-center rounded-control opacity-0 transition-opacity focus-within:opacity-100 group-hover/col:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100"
          >
          {c.kind === "cell" ? (
            <ColumnMenu
              {...menuProps(c)}
              // Destructive: remove_run_of_show_column deletes this column's key from every
              // row's cells, so its text is gone for good. Hide is the safe option.
              onRemove={() =>
                removeColumn.mutate({ sheetId: sheet.id, key: c.key })
              }
              // Only visible department columns are rendered here. One column at a time:
              // picking another replaces the pick, picking the picked one stops showing.
              isLiveNotes={sheet.live_notes_column === c.key}
              onToggleLiveNotes={() =>
                setLiveNotes.mutate({
                  sheetId: sheet.id,
                  key: sheet.live_notes_column === c.key ? null : c.key,
                })
              }
            />
          ) : (
            <ColumnMenu
              {...menuProps(c)}
              builtin={{
                defaultLabel: c.defaultLabel ?? c.label,
                renamed: c.customLabel,
                onReset: () => patchColumn(c, { label: null }),
              }}
            />
          )}
          </div>
          <ColumnResizeHandle
            label={t("columns.resize", { column: c.label })}
            width={c.width}
            onPreview={(width) =>
              setResizing({
                key: c.key,
                base: savedWidth(c.key) ?? c.width,
                width,
              })
            }
            onCommit={(width) => {
              const base = savedWidth(c.key) ?? c.width;
              setResizing((r) =>
                r && r.key === c.key
                  ? { ...r, width }
                  : { key: c.key, base, width },
              );
              patchColumn(
                c,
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

  const liveProps = (rowId: string) => {
    if (!live) return {};
    const liveStatus = live.statuses.get(rowId);
    return {
      liveStatus,
      progress: liveStatus === "current" ? live.progress : undefined,
      actualSeconds: live.actual.get(rowId) ?? null,
      remainingSeconds: liveStatus === "current" ? (live.remaining ?? null) : null,
      liveNotesKey: liveStatus === "current" ? (live.notesKey ?? null) : null,
      rowRef: liveStatus === "current" ? live.currentRef : undefined,
    };
  };

  const rowProps = (row: RunOfShowViewRow, index: number) => ({
    ...liveProps(row.id),
    row,
    index,
    count,
    columns: cols,
    nav,
    bandLabel: titleLabel,
    booked,
    bookingFlowOn,
    atLimit,
    picked: selection.isPicked(row.id),
    selecting,
    pinned,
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
      {/* The labels stick under the page's stuck band; the rows scroll sideways under them. */}
      <div role="grid" aria-label={t("grid.label")} onKeyDown={onKeyDown}>
        <PinnedScroll header={header}>
          <div className="min-w-max">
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
        </PinnedScroll>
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
          onShow={(c) => patchColumn(c, { visible: true })}
        />
      </div>
      {selecting && (
        <SelectionBar
          rows={pickedRows.map((p) => p.row)}
          onClear={selection.clear}
          onSave={() => setSaveOpen(true)}
        />
      )}
      <SaveSegmentDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        sheetId={sheet.id}
        rows={pickedRows}
        onSaved={selection.clear}
      />
      <LibraryPanel
        anchor={libraryAnchor}
        onClose={() => setLibraryAnchor(null)}
        sheetId={sheet.id}
        rowCount={count}
      />
    </div>
  );
}
