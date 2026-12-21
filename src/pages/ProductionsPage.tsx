import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Reorder } from "framer-motion";
import { useCan } from "@/hooks/useCapabilities";
import { useShows, useArchiveShow, useDeleteShow, useReorderShows, type ShowWithStats } from "@/hooks/useShows";
import { isSyncedShow, canHardDeleteShow, reconcileDragOrder } from "@/lib/catalog";
import { showSlots } from "@/lib/settings";
import { formatDateDMY } from "@/lib/dates";
import { showIdentityLabel } from "@/types";
import { ShowFormDialog } from "@/components/catalog/ShowFormDialog";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/common/IconTooltip";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { GripVertical, Pencil, Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { useColumnTemplate } from "@/features/editor/EditorContext";
import { useColumnHeaders, useColumnLabels } from "@/features/editor/useColumnHeaders";
import { ColumnLayoutEditor } from "@/features/editor/ColumnLayoutEditor";
import { PageMini } from "@/components/minis/PageMini";
import { FinishSetupLink } from "@/components/getRunning/v3/FinishSetupLink";
import { stepsForRoute } from "@/lib/getRunning/stepFeature";
import { ROUTES } from "@/config/app.config";
import { useListColumns } from "@/hooks/useListColumns";
import type { ListColumn } from "@/lib/listColumns/fitColumns";
import { ColumnsMenu, HiddenColumnsChip } from "@/components/ui/columns-menu";
import { PINNED, PINNED_ON_WELL } from "@/components/ui/pinned-cell";
import { cn } from "@/lib/utils";

type StatusFilter = "active" | "archived" | "all";

/** The gap between a row's items (gap-3). */
const GAP = 12;
/** Everything in a row that is not a column: the row's padding (px-4) and the action cell
 *  (w-24, the same in the header and every row). The gap before it belongs to the last column. */
const FIXED_WIDTH = 32 + 96;

/**
 * The pixels each column needs: its rendered width (see `colWidth`) plus the gap after it, so
 * the list overflows exactly when its content no longer fits. Also the order columns step
 * aside in when the list is narrow: category first, then the sub-program, which folds under
 * the name. The first column's 176 (min-w-44) already holds the drag grip.
 */
function columnFit(colId: string, isFirst: boolean): Pick<ListColumn, "minWidth" | "autoHide"> {
  if (isFirst) return { minWidth: 176 + GAP };
  switch (colId) {
    case "shows.program": return { minWidth: 176 + GAP };
    case "shows.sub_program": return { minWidth: 144 + GAP, autoHide: 2 };
    case "shows.category": return { minWidth: 128 + GAP, autoHide: 1 };
    case "_computed.slots":
    case "_computed.date_count": return { minWidth: 80 + GAP };
    default: return { minWidth: 112 + GAP };
  }
}

/** Tailwind width for a productions column; `columnFit` declares the same widths in pixels.
 *  The first visible column flexes (identity) while the list fits. While it scrolls, the row is
 *  only as wide as its content, so the first column takes its declared width instead of growing
 *  to its longest name. */
function colWidth(colId: string, isFirst: boolean, overflow = false): string {
  if (isFirst) return overflow ? "w-44 shrink-0" : "flex-1 min-w-44";
  switch (colId) {
    case "shows.program": return "w-44 shrink-0";
    case "shows.sub_program": return "w-36 shrink-0";
    case "shows.category": return "w-32 shrink-0";
    case "_computed.slots":
    case "_computed.date_count": return "w-20 shrink-0";
    case "shows.status": return "w-28 shrink-0";
    default: return "w-28 shrink-0";
  }
}

export default function ProductionsPage() {
  const { t } = useTranslation("productions");
  const { t: tc } = useTranslation("common");
  const STATUS_LABEL: Record<string, string> = {
    active: t("status.active"), archived: t("status.archived"), draft: t("status.draft"),
  };
  const canManageProductions = useCan("manage_productions");
  const canArchiveProductions = useCan("archive_productions");
  const canReorderProductions = useCan("reorder_productions");
  const canHardDelete = useCan("hard_delete_productions");
  const { data: shows, isLoading, isError } = useShows();
  const archive = useArchiveShow();
  const del = useDeleteShow();
  const reorder = useReorderShows();

  const { orderedColumns } = useColumnTemplate("shows-productions");
  const columnHeaders = useColumnHeaders(orderedColumns);
  const columnLabels = useColumnLabels(orderedColumns);
  const visibleColumns = useMemo(() => orderedColumns.filter((c) => c.visible), [orderedColumns]);
  const firstColId = visibleColumns[0]?.columnId;

  // The menu lists only the columns the template shows; the first one never hides.
  const listColumns = useMemo<ListColumn[]>(
    () =>
      columnHeaders.map(({ columnId, headerLabel }, index) => ({
        id: columnId,
        label: columnLabels.get(columnId) ?? headerLabel,
        ...columnFit(columnId, index === 0),
        // The sub-program folds under the name only; under any other first column it steps aside.
        ...(columnId === "shows.sub_program" && firstColId === "shows.program" ? { foldInto: firstColId } : {}),
      })),
    [columnHeaders, columnLabels, firstColId],
  );
  const { ref: measureList, fit, choices, setChoice, reset, canReset } = useListColumns("productions", listColumns, FIXED_WIDTH);
  const columnsMenu = { columns: listColumns, fit, choices, onChange: setChoice, onReset: reset, canReset };
  const shownColumns = new Set(fit.shown);
  const foldedColumns = fit.folded;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ShowWithStats | null>(null);
  const [order, setOrder] = useState<ShowWithStats[]>([]);

  const filtered = useMemo(() => {
    const list = shows ?? [];
    if (statusFilter === "all") return list;
    return list.filter((s) => s.status === statusFilter);
  }, [shows, statusFilter]);

  // Reconcile the local drag order with server/filter data WITHOUT clobbering an
  // in-progress reorder. reconcileDragOrder keeps the local order only while a drag is
  // active (isDragging); once settled it adopts server order on a same-id-set change so a
  // DIFFERENT client's committed reorder syncs in. A membership change always adopts server data.
  const draggingRef = useRef(false);
  useEffect(() => {
    setOrder((prev) => reconcileDragOrder(prev, filtered, draggingRef.current));
  }, [filtered]);

  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (s: ShowWithStats) => { setEditing(s); setFormOpen(true); };
  const onDragStart = () => { draggingRef.current = true; };
  // A drag that starts on a production's name ends with a click on it; ignore that one so
  // reordering never opens the edit dialog.
  const justDraggedRef = useRef(false);
  const openEditFromName = (s: ShowWithStats) => {
    if (justDraggedRef.current) return;
    openEdit(s);
  };
  const persistOrder = () => {
    draggingRef.current = false;
    justDraggedRef.current = true;
    window.setTimeout(() => { justDraggedRef.current = false; }, 300);
    reorder.mutate(order.map((s) => s.id));
  };

  const onDelete = (s: ShowWithStats) =>
    del.mutate(s.id, { onSuccess: () => toast.success(t("listToasts.deleted")), onError: (e) => toast.error((e as Error).message) });
  const onArchive = (s: ShowWithStats, archived: boolean) =>
    archive.mutate({ id: s.id, archived }, {
      onSuccess: () => toast.success(archived ? t("listToasts.archived") : t("listToasts.restored")),
      onError: (e) => toast.error((e as Error).message),
    });

  const reorderable = statusFilter === "active" && canReorderProductions;

  if (isError) {
    return <Alert variant="destructive"><AlertDescription>{t("errors.loadFailed")}</AlertDescription></Alert>;
  }

  const cellContent = (s: ShowWithStats, colId: string) => {
    const slots = showSlots(s);
    switch (colId) {
      case "shows.program": return s.program || <span className="text-muted-foreground">—</span>;
      case "shows.sub_program": return s.sub_program || <span className="text-muted-foreground">—</span>;
      case "shows.category": return s.category || <span className="text-muted-foreground">—</span>;
      case "shows.main_cast_slots": return s.main_cast_slots ?? <span className="text-muted-foreground">—</span>;
      case "shows.understudy_slots": return s.understudy_slots ?? <span className="text-muted-foreground">—</span>;
      case "shows.sort_order": return s.sort_order ?? <span className="text-muted-foreground">—</span>;
      case "shows.created_at":
        return s.created_at ? formatDateDMY(s.created_at.slice(0, 10)) : <span className="text-muted-foreground">—</span>;
      case "_computed.slots":
        return slots
          ? <span className="tabular-nums">{slots.main_cast} + {slots.understudies}</span>
          : <Badge variant="secondary" className="bg-destructive/10 text-destructive text-xs">{t("row.unconfigured")}</Badge>;
      case "_computed.date_count": return t("row.dateCount", { count: s.dateCount });
      case "shows.status":
        return (
          <div className="flex items-center gap-1">
            {isSyncedShow(s) && <Badge variant="secondary" className="bg-well-tint text-muted-foreground text-xs">{t("row.synced")}</Badge>}
            <Badge variant="secondary" className="text-xs">{STATUS_LABEL[s.status] ?? s.status}</Badge>
          </div>
        );
      default: return <span className="text-muted-foreground">—</span>;
    }
  };

  const renderRow = (s: ShowWithStats, draggable: boolean) => {
    const synced = isSyncedShow(s);
    const deletable = canHardDelete && canHardDeleteShow({ synced, dateCount: s.dateCount });
    const label = showIdentityLabel(s);
    return (
      <div className="flex items-center gap-3 px-4 py-3 border-b last:border-b-0">
        {visibleColumns.filter((c) => shownColumns.has(c.columnId)).map((c) => {
          if (c.columnId !== firstColId) {
            return (
              <div key={c.columnId} data-column={c.columnId} className={`${colWidth(c.columnId, false)} text-sm text-muted-foreground`}>
                {cellContent(s, c.columnId)}
              </div>
            );
          }
          // The first column carries the grip, so both stay put while the list scrolls sideways,
          // and any column folded into it as a grey second line.
          const foldedLines = foldedColumns
            .map((id) => (id === "shows.sub_program" ? s.sub_program : null))
            .filter((v): v is string => Boolean(v));
          return (
            <div
              key={c.columnId}
              data-column={c.columnId}
              className={cn("flex items-center gap-3", colWidth(c.columnId, true, fit.overflow), fit.overflow && PINNED)}
            >
              {draggable && <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab shrink-0" />}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">
                  {canManageProductions ? (
                    <button
                      type="button"
                      onClick={() => openEditFromName(s)}
                      className="max-w-full truncate rounded-chip text-left underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {cellContent(s, c.columnId)}
                    </button>
                  ) : cellContent(s, c.columnId)}
                </div>
                {foldedLines.map((line) => (
                  <div key={line} className="truncate text-xs text-muted-foreground">{line}</div>
                ))}
              </div>
            </div>
          );
        })}
        <div data-actions className="ml-auto flex w-24 items-center justify-end gap-1 shrink-0">
          <IconTooltip label={canManageProductions ? t("tooltips.edit", { name: label }) : t("tooltips.noPermissionEdit")}>
            <Button variant="ghost" size="icon" onClick={() => openEdit(s)} aria-label={t("tooltips.edit", { name: label })} disabled={!canManageProductions}>
              <Pencil className="h-4 w-4" />
            </Button>
          </IconTooltip>
          <IconTooltip label={!canArchiveProductions ? t("tooltips.noPermissionArchive") : s.status === "archived" ? t("tooltips.restore") : t("tooltips.archive")}>
            <Button variant="ghost" size="icon" onClick={() => onArchive(s, s.status !== "archived")} aria-label={t("tooltips.toggleArchive")} disabled={!canArchiveProductions}>
              {s.status === "archived" ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
            </Button>
          </IconTooltip>
          {canHardDelete && (
            <AlertDialog>
              <IconTooltip label={deletable ? t("tooltips.delete") : synced ? t("tooltips.deleteSyncedBlocked") : t("tooltips.deleteHasDates")}>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="icon" data-testid={`delete-${s.id}`} disabled={!deletable} aria-label={t("tooltips.delete")}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </AlertDialogTrigger>
              </IconTooltip>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("deleteDialog.title")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("deleteDialog.description", { name: label })}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("deleteDialog.cancel")}</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(s)}>{t("deleteDialog.confirm")}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-display-sm font-semibold tracking-tight">{t("page.title")}</h1>
          <p className="text-lead text-muted-foreground mt-1">{t("page.description")}</p>
        </div>
        <div className="flex items-center gap-2">
          <FinishSetupLink steps={stepsForRoute(ROUTES.PRODUCTIONS)} />
          <Button onClick={openCreate} disabled={!canManageProductions}
            title={canManageProductions ? undefined : t("tooltips.noPermissionCreate")}>
            {t("page.newProduction")}
          </Button>
        </div>
      </div>

      <PageMini page="productions" />

      <div className="flex items-center gap-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
          <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">{t("filter.active")}</SelectItem>
            <SelectItem value="archived">{t("filter.archived")}</SelectItem>
            <SelectItem value="all">{t("filter.all")}</SelectItem>
          </SelectContent>
        </Select>
        <ColumnsMenu {...columnsMenu} />
      </div>

      <ColumnLayoutEditor pageKey="shows-productions" />

      {isLoading ? (
        <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : (order.length === 0 ? (
        <Card><CardContent className="py-12 text-center text-muted-foreground">{t("empty")}</CardContent></Card>
      ) : (
        <>
        <Card><CardContent className="p-0">
          <div
            ref={measureList}
            data-overflow={fit.overflow ? "true" : "false"}
            className="group/list overflow-x-auto"
          >
          <div className={cn(fit.overflow && "w-max min-w-full")}>
          <div className="flex items-center gap-3 px-4 py-2 border-b bg-well-tint text-xs font-medium text-muted-foreground">
            {columnHeaders.filter(({ columnId }) => shownColumns.has(columnId)).map(({ columnId, headerLabel }) =>
              columnId === firstColId ? (
                <div
                  key={columnId}
                  data-column={columnId}
                  className={cn("flex items-center gap-3", colWidth(columnId, true, fit.overflow), fit.overflow && cn(PINNED, PINNED_ON_WELL))}
                >
                  {reorderable && <span className="h-4 w-4 shrink-0" aria-hidden />}
                  <span className="min-w-0 truncate">{headerLabel}</span>
                </div>
              ) : (
                <div key={columnId} data-column={columnId} className={colWidth(columnId, false)}>{headerLabel}</div>
              ),
            )}
            <div data-actions className="ml-auto flex w-24 shrink-0 justify-end">
              <HiddenColumnsChip {...columnsMenu} />
            </div>
          </div>
          {reorderable ? (
            <Reorder.Group axis="y" values={order} onReorder={setOrder}>
              {order.map((s) => (
                // Each row is its own layer, so the pinned names (z-10) of the other rows stay
                // inside it and the dragged row (framer gives it z-index 1) passes over them.
                <Reorder.Item key={s.id} value={s} className="relative isolate" onDragStart={onDragStart} onDragEnd={persistOrder}>
                  {renderRow(s, true)}
                </Reorder.Item>
              ))}
            </Reorder.Group>
          ) : (
            order.map((s) => <div key={s.id}>{renderRow(s, false)}</div>)
          )}
          </div>
          </div>
        </CardContent></Card>
        {fit.overflow && <p className="text-xs text-muted-foreground">{tc("columns.scrollHint")}</p>}
        </>
      ))}

      <ShowFormDialog open={formOpen} onOpenChange={setFormOpen} show={editing} allShows={shows ?? []} />
    </div>
  );
}
