import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HireOrderStatusBadge } from "@/components/hireOrders/HireOrderStatusBadge";
import { Token } from "@/components/ui/token";
import { BatchIssuePreflightDialog, type BatchPreflightOrder } from "./BatchIssuePreflightDialog";
import { formatMoney } from "@/lib/hireOrders/money";
import { formatDateDMY, isPastDate, pastRowClassName } from "@/lib/dates";
import { orderDate } from "@/lib/hireOrders/orderDate";
import { cn } from "@/lib/utils";
import type { OrderData } from "@/lib/hireOrders/types";
import { useHireOrderAction, type IssueResult } from "@/hooks/useHireOrders";
import { useListColumns } from "@/hooks/useListColumns";
import type { ListColumn } from "@/lib/listColumns/fitColumns";
import { ColumnsMenu } from "@/components/ui/columns-menu";
import type { HireOrderListRow, HireOrderStatus } from "@/data/hireOrders";

/** Only draft/ready orders can be batch-issued. */
function isIssuable(status: string): boolean {
  return status === "draft" || status === "ready";
}

/** Statuses that still owe the artist a signed order. Neither countersigned
 *  (already done) nor void (a dead order is never "outstanding") belong here. */
const OUTSTANDING_STATUSES: ReadonlySet<HireOrderStatus> = new Set(["draft", "ready", "issued"]);

/** An order is overdue when its engagement date (via the shared `orderDate()`
 *  -- the same date the timeframe filter and the past tint key on) has
 *  already passed while the order is still outstanding (not countersigned,
 *  not cancelled/void). A countersigned or void order is never overdue: the
 *  paperwork is either done or moot. */
function isOverdue(o: HireOrderListRow, rowDate: Date | null): boolean {
  return !!rowDate && isPastDate(rowDate) && OUTSTANDING_STATUSES.has(o.status);
}

/** The selection checkbox and the chevron: not columns, never in the menu. */
const FIXED_WIDTH = 90;

type ColumnId = "order" | "artist" | "date" | "fee" | "status";

interface Props {
  orders: HireOrderListRow[];
  orgId: string;
  onRowClick: (id: string) => void;
}

/**
 * The V4 order list: a row-selectable table (checkbox column drives the bulk
 * action bar) plus the table itself. Order number and date render mono; fee
 * is right-aligned tabular. Clicking a row (outside the checkbox), or
 * focusing it and pressing Enter/Space, opens the slide-over via
 * `onRowClick`. The checkbox cell stops both click and keydown propagation
 * so toggling selection (mouse or keyboard) never also opens the row.
 */
export function OrdersTable({ orders, orgId, onRowClick }: Props) {
  const { t, i18n } = useTranslation("hireOrdersPages");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchOpen, setBatchOpen] = useState(false);
  const action = useHireOrderAction();

  // No column steps aside on its own here: people hide columns by hand, and a narrow table
  // scrolls sideways with the checkbox and the number pinned.
  const listColumns = useMemo<ListColumn[]>(
    () => [
      { id: "order", label: t("ordersTable.colOrder"), minWidth: 150 },
      { id: "artist", label: t("ordersTable.colArtist"), minWidth: 200 },
      { id: "date", label: t("ordersTable.colDate"), minWidth: 110 },
      { id: "fee", label: t("ordersTable.colFee"), minWidth: 100 },
      { id: "status", label: t("ordersTable.colStatus"), minWidth: 110 },
    ],
    [t],
  );
  const { ref: measureList, fit, choices, setChoice, reset, canReset } = useListColumns("contracts", listColumns, FIXED_WIDTH);
  const shown = new Set(fit.shown as ColumnId[]);
  // The checkbox and the number are always marked pinned; they only stick once the Table itself
  // measures that it scrolls. The number sits 40px in, past the checkbox, only while stuck.
  const pinnedOrder = "group-data-[overflow=true]/list:left-10";
  // Only the last pinned cell draws the hairline: drop it from the checkbox while the number
  // sits beside it.
  const checkboxCell = cn(shown.has("order") && "group-data-[overflow=true]/list:border-r-0");

  // Prune the selection to whatever is currently present in `orders`: the
  // caller (HireOrdersPage) re-derives this list on every status-chip click
  // and search keystroke, and a row selected before such a change must not
  // linger in `selected` once it scrolls out of view. Without this, a stale
  // id could sit in `selected` unrevalidated against its current status and
  // still reach the issue mutation. Returning the same Set reference when
  // nothing changed is a no-op setState (React bails out of the re-render).
  // Adjust-during-render keyed on the visible id set instead of a
  // setState-in-effect. The functional updater still returns the same Set
  // reference when nothing changed, so React bails out of the re-render.
  const ordersKey = orders.map((o) => o.id).join(",");
  const [prunedKey, setPrunedKey] = useState(ordersKey);
  if (ordersKey !== prunedKey) {
    setPrunedKey(ordersKey);
    setSelected((prev) => {
      const visibleIds = new Set(orders.map((o) => o.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }

  const allSelected = orders.length > 0 && orders.every((o) => selected.has(o.id));
  const someSelected = selected.size > 0;
  // Rows currently both selected AND visible. Guarding on `.length ===
  // selected.size` (rather than a bare `.every`, which is vacuously true on
  // an empty array) closes the window — before the prune effect above has
  // flushed — where every visible selected row happens to be issuable but
  // the selection also still holds hidden, unrevalidated ids.
  const selectedRows = orders.filter((o) => selected.has(o.id));
  const canIssueSelected =
    someSelected && selectedRows.length === selected.size && selectedRows.every((o) => isIssuable(o.status));

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(orders.map((o) => o.id)));
  };
  const toggleRow = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleIssueSelected = () => setBatchOpen(true);

  const issueIds = (idsToIssue: string[]) => {
    if (idsToIssue.length === 0) return;
    action.mutate(
      { action: "issue", org_id: orgId, order_ids: idsToIssue },
      {
        // Only drop the ids that actually succeeded -- a per-row validation
        // failure (e.g. missing fee) must keep its order checked so the
        // producer can fix it and retry immediately, instead of losing the
        // selection and having to re-find the failed rows in the table.
        onSuccess: (data) => {
          const failedIds = new Set(((data ?? {}) as IssueResult).failed?.map((f) => f.order_id) ?? []);
          setSelected((prev) => {
            const next = new Set(prev);
            for (const id of idsToIssue) {
              if (!failedIds.has(id)) next.delete(id);
            }
            return next;
          });
        },
      },
    );
    setBatchOpen(false);
  };

  return (
    <div className="space-y-3">
      {someSelected && (
        <div className="flex items-center justify-between rounded-card border border-border bg-well-tint px-4 py-2">
          <p className="text-sm text-muted-foreground">{t("ordersTable.selected", { count: selected.size })}</p>
          <Button size="sm" onClick={handleIssueSelected} disabled={!canIssueSelected || action.isPending}>
            {t("ordersTable.issueSelected")}
          </Button>
        </div>
      )}
      <BatchIssuePreflightDialog
        open={batchOpen}
        onOpenChange={setBatchOpen}
        orgId={orgId}
        orders={orders
          .filter((o) => selected.has(o.id) && isIssuable(o.status))
          .map((o) => ({
            id: o.id,
            order_no: o.order_no,
            artistName: o.artists?.name ?? t("common.unknownArtist"),
            data: (o.data ?? {}) as OrderData,
            terms_variant: o.terms_variant,
          } satisfies BatchPreflightOrder))}
        onConfirm={issueIds}
        isIssuing={action.isPending}
      />
      <div className="flex justify-end">
        <ColumnsMenu columns={listColumns} fit={fit} choices={choices} onChange={setChoice} onReset={reset} canReset={canReset} />
      </div>
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <div ref={measureList}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={cn("w-10", checkboxCell)} pinned>
                  <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label={t("ordersTable.selectAllAria")} />
                </TableHead>
                {shown.has("order") && <TableHead pinned className={pinnedOrder}>{t("ordersTable.colOrder")}</TableHead>}
                {shown.has("artist") && <TableHead>{t("ordersTable.colArtist")}</TableHead>}
                {shown.has("date") && <TableHead>{t("ordersTable.colDate")}</TableHead>}
                {shown.has("fee") && <TableHead numeric>{t("ordersTable.colFee")}</TableHead>}
                {shown.has("status") && <TableHead>{t("ordersTable.colStatus")}</TableHead>}
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => {
                const rowDate = orderDate(o);
                return (
                <TableRow
                  key={o.id}
                  className={cn('cursor-pointer', pastRowClassName(rowDate))}
                  onClick={() => onRowClick(o.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onRowClick(o.id);
                    }
                  }}
                >
                  <TableCell pinned className={checkboxCell} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selected.has(o.id)}
                      onCheckedChange={() => toggleRow(o.id)}
                      aria-label={t("ordersTable.selectRowAria", { orderNo: o.order_no })}
                    />
                  </TableCell>
                  {shown.has("order") && (
                    <TableCell pinned className={cn("text-sm", pinnedOrder)}><Token>{o.order_no}</Token></TableCell>
                  )}
                  {shown.has("artist") && (
                    <TableCell>
                      <div className="text-sm font-medium text-foreground">{o.artists?.name ?? t("common.unknownArtist")}</div>
                      <div className="text-xs text-muted-foreground">{o.show_dates?.venue || t("common.notSet")}</div>
                    </TableCell>
                  )}
                  {shown.has("date") && (
                    <TableCell className="text-sm tabular-nums whitespace-nowrap">
                      {o.show_dates?.date ? formatDateDMY(o.show_dates.date) : t("common.notSet")}
                    </TableCell>
                  )}
                  {shown.has("fee") && (
                    <TableCell numeric className="text-sm">
                      {o.fee_amount != null ? formatMoney(o.fee_amount, o.fee_currency, i18n.language) : t("common.notSet")}
                    </TableCell>
                  )}
                  {shown.has("status") && (
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <HireOrderStatusBadge status={o.status} />
                        {isOverdue(o, rowDate) && <Badge variant="risk">{t("ordersTable.overdue")}</Badge>}
                      </div>
                    </TableCell>
                  )}
                  <TableCell>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </TableCell>
                </TableRow>
                );
              })}
              {orders.length === 0 && (
                <TableRow>
                  <TableCell colSpan={fit.shown.length + 2} className="py-12 text-center text-muted-foreground">
                    {t("ordersTable.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
