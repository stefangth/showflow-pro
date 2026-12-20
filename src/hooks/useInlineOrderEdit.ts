import { useState } from "react";
import { useUpdateHireOrderDraft } from "@/hooks/useHireOrders";
import { applyInlineFieldEdit, type InlineEditKey } from "@/lib/hireOrders/inlineEdit";
import type { FieldSource, OrderData } from "@/lib/hireOrders/types";

export interface InlineEditableOrder {
  id: string;
  status: string;
  data: unknown;
  fee_currency: string | null;
}

/**
 * Edit one value of a draft or ready hire order in place (side panel, order page).
 * One value is open at a time. `save` resolves once stored and closes the field; on
 * failure it rethrows (the mutation already toasts) so the field stays open.
 */
export function useInlineOrderEdit(order: InlineEditableOrder | null, enabled: boolean) {
  const update = useUpdateHireOrderDraft();
  // Keyed by order id, so a field left open does not carry over to the next order.
  const [editing, setEditing] = useState<{ orderId: string; key: InlineEditKey } | null>(null);
  const editable = enabled && !!order && (order.status === "draft" || order.status === "ready");
  const editingKey = editable && editing && editing.orderId === order?.id ? editing.key : null;
  const setEditingKey = (key: InlineEditKey | null) =>
    setEditing(key && order ? { orderId: order.id, key } : null);

  async function save(key: InlineEditKey, raw: string, source: Extract<FieldSource, "manual" | "showflow"> = "manual") {
    if (!order) return;
    const patch = applyInlineFieldEdit((order.data ?? {}) as OrderData, key, raw, order.fee_currency, source);
    await update.mutateAsync({ id: order.id, patch });
    setEditing(null);
  }

  return { editable, editingKey, setEditingKey, save, saving: update.isPending };
}
