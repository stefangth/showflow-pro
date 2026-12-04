import { openPdfBase64 } from "@/lib/hireOrders/openPdf";

/** The generate-hire-orders request that fetches a document to view. A real org gets a
 *  signed URL for the stored PDF. A shared sample org has no stored PDFs (its seeded
 *  orders were never rendered), so it asks for the on-the-fly watermarked preview, which
 *  persists nothing. */
export function viewOrderRequest(isSample: boolean, orgId: string, orderId: string): Record<string, unknown> {
  return {
    action: isSample ? "preview" : "download-url",
    org_id: orgId,
    order_id: orderId,
  };
}

/** Open whatever viewOrderRequest returned: a signed URL in a new tab, or preview bytes. */
export function openViewedOrder(res: unknown): void {
  const body = res as { url?: string; pdf_base64?: string } | null;
  if (body?.url) window.open(body.url, "_blank", "noopener,noreferrer");
  else if (body?.pdf_base64) openPdfBase64(body.pdf_base64);
}

/** The PDF shown inline for a viewed order: a signed URL, or a data URI for preview bytes. */
export function viewedOrderSrc(res: unknown): string | null {
  const body = res as { url?: string; pdf_base64?: string } | null;
  if (body?.url) return body.url;
  if (body?.pdf_base64) return `data:application/pdf;base64,${body.pdf_base64}`;
  return null;
}
