import { useEffect, useRef, useState } from "react";
import { useUpdateHireOrderDraft } from "@/hooks/useHireOrders";
import { applyInlineFieldEdit, snapValue, type InlineEditKey } from "@/lib/hireOrders/inlineEdit";
import type { FieldSource, OrderData } from "@/lib/hireOrders/types";
import { isNewerVersion } from "@/lib/hireOrders/version";

export interface InlineEditableOrder {
  id: string;
  status: string;
  data: unknown;
  fee_currency: string | null;
  /** The version this copy of the order was read at; saves are refused once it is stale. */
  updated_at: string;
}

type SaveSource = Extract<FieldSource, "manual" | "showflow">;

/**
 * Edit one value of a draft or ready hire order in place (side panel, order page).
 * One value is open at a time. `save` resolves once stored and refetched, then
 * closes that field; on failure it rethrows (the mutation already toasts) so it stays open.
 *
 * Saves write the whole `data` column, so they run one after another, and each builds on
 * the data the previous save wrote: a quick second save never undoes the first while the
 * refetch is still on its way.
 *
 * Each save also expects the version it builds on (the order's `updated_at`, or the one the
 * previous save wrote). If someone else saved in between, nothing is written, the mutation
 * shows the reload message and the field stays open with what was typed.
 */
export function useInlineOrderEdit(order: InlineEditableOrder | null, enabled: boolean) {
  const update = useUpdateHireOrderDraft();
  // Keyed by order id, so a field left open does not carry over to the next order.
  const [editing, setEditing] = useState<{ orderId: string; key: InlineEditKey } | null>(null);
  const [busy, setBusy] = useState(0);
  // The latest order for a queued save, which runs after later renders.
  const orderRef = useRef(order);
  // What the last save wrote, until the refetched order arrives.
  const written = useRef<{ orderId: string; data: OrderData; updatedAt: string } | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const orderUpdatedAt = order?.updated_at;
  useEffect(() => {
    orderRef.current = order;
  });
  // Forget the last own write once the order has caught up with it or moved past it
  // (someone else's save, or a write that leaves `data` alone, such as a currency or
  // status change). Keyed on the version, not on `data`: a version bump with the same
  // data must still be picked up, and an older refetch landing late must not drop it.
  useEffect(() => {
    const own = written.current;
    // A version that does not parse makes isNewerVersion false, so the ref is dropped
    // and the next save falls back to the order's own version: the safe direction.
    if (own && orderUpdatedAt && !isNewerVersion(own.updatedAt, orderUpdatedAt)) written.current = null;
  }, [orderUpdatedAt]);

  const editable = enabled && !!order && (order.status === "draft" || order.status === "ready");
  const editingKey = editable && editing && editing.orderId === order?.id ? editing.key : null;
  const setEditingKey = (key: InlineEditKey | null) =>
    setEditing(key && order ? { orderId: order.id, key } : null);
  const closeIf = (orderId: string, key: InlineEditKey) =>
    setEditing((cur) => (cur && cur.orderId === orderId && cur.key === key ? null : cur));

  async function run(orderId: string, key: InlineEditKey, raw: string, source: SaveSource, shown?: string) {
    const current = orderRef.current;
    if (!current || current.id !== orderId) return;
    const own = written.current?.orderId === orderId ? written.current : null;
    const base = own ? own.data : ((current.data ?? {}) as OrderData);
    const expectedUpdatedAt = own ? own.updatedAt : current.updated_at;
    // Unchanged: write nothing, so an untouched value keeps its source.
    if (raw.trim() === (shown ?? snapValue(base, key)).trim()) {
      closeIf(orderId, key);
      return;
    }
    const patch = applyInlineFieldEdit(base, key, raw, current.fee_currency, source);
    setBusy((n) => n + 1);
    try {
      const { updatedAt } = await update.mutateAsync({ id: orderId, patch, expectedUpdatedAt });
      // mutateAsync resolves after the hire order refetch (useUpdateHireOrderDraft).
      // By then the refetched order usually holds this same data and version, so the ref
      // is a harmless duplicate until a newer version clears it. It matters when the
      // refetch lags or a later queued save runs before this render: that save then
      // builds on what was written, not on the older order.
      written.current = { orderId, data: patch.data as OrderData, updatedAt };
    } finally {
      setBusy((n) => n - 1);
    }
    closeIf(orderId, key);
  }

  /** `shown` is the value the field opened with, when that differs from the order's own
   *  (a linked fallback): saving it unchanged then writes nothing. */
  function save(key: InlineEditKey, raw: string, source: SaveSource = "manual", shown?: string) {
    if (!order) return Promise.resolve();
    const orderId = order.id;
    const next = queue.current.catch(() => {}).then(() => run(orderId, key, raw, source, shown));
    queue.current = next;
    return next;
  }

  return { editable, editingKey, setEditingKey, save, saving: busy > 0 || update.isPending };
}
