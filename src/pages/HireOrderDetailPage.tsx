import { useEffect, useState, type ReactNode } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, FileText, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/common/IconTooltip";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAuth } from "@/features/auth/AuthContext";
import { useCan } from "@/hooks/useCapabilities";
import {
  useHireOrder,
  useHireOrderAction,
  useMarkCountersigned,
  useHireOrderCountersignMode,
  useMarkHireOrderSeen,
} from "@/hooks/useHireOrders";
import { useMyArtist } from "@/hooks/useMyArtist";
import { canArtistSign } from "@/lib/hireOrders/signing";
import { SignHireOrderDialog } from "@/components/hireOrders/SignHireOrderDialog";
import { invokeHireOrderAction, type HireOrderRow } from "@/data/hireOrders";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/hireOrders/money";
import { Token } from "@/components/ui/token";
import { formatDateDMY } from "@/lib/dates";
import { isSampleOrg } from "@/lib/sample";
import { openViewedOrder, viewedOrderSrc, viewOrderRequest } from "@/lib/hireOrders/viewOrder";
import { ROUTES } from "@/config/app.config";
import type { OrderData } from "@/lib/hireOrders/types";
import { OrderTimeline } from "@/components/hireOrders/OrderTimeline";
import { OrderFactsRail } from "@/components/hireOrders/OrderFactsRail";
import { HireOrderStatusBadge } from "@/components/hireOrders/HireOrderStatusBadge";
import { InlineEditField } from "@/components/hireOrders/InlineEditField";
import { MismatchNote, OrderMismatchNotice } from "@/components/hireOrders/OrderMismatchNotice";
import { useInlineOrderEdit } from "@/hooks/useInlineOrderEdit";
import { snapValue, type InlineEditKey } from "@/lib/hireOrders/inlineEdit";
import { orderMismatches } from "@/lib/hireOrders/mismatch";

const snap = snapValue;

/**
 * Full-page hire-order document viewer at `/hire-orders/:id`. This is where the
 * issued-order email (Task 8) and artist notifications land. Layout follows the
 * V3 design: a header strip, then a `1fr 312px` grid of the embedded PDF (left)
 * and a status rail (right).
 *
 * Access is enforced by RLS: `useHireOrder` fails for an order the caller cannot
 * see (a non-owned order for an artist, a cross-org order), so the destructive
 * Alert IS the access-denied path — there is deliberately no separate
 * client-side ownership check.
 */
export default function HireOrderDetailPage() {
  const { t } = useTranslation("hireOrdersPages");
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentOrg, hasRole } = useAuth();
  const orgId = currentOrg?.id ?? "";
  // Gates only the "Mark countersigned" control below -- the broad canManage
  // producer/admin-vs-artist split (Edit visibility, the download fallback) is unchanged.
  const canManageCountersign = useCan("manage_countersign");

  const { data: order, isLoading, isError, error } = useHireOrder(id);
  const action = useHireOrderAction();
  const countersign = useMarkCountersigned();
  const countersignMode = useHireOrderCountersignMode(orgId);
  const { data: myArtist } = useMyArtist();
  const canManage = hasRole("admin") || hasRole("producer");
  // Whether the current viewer is the artist this order is issued to -- shared
  // by the signing gate below and the seen-stamping effect further down.
  const isLinkedArtist = !!myArtist && !!order && myArtist.id === order.artist_id;
  // The signing mode follows the mode the order was ISSUED under (frozen in
  // issue_snapshot), not the org's current setting — so an electronic-issued order
  // keeps showing "Review & sign" to the artist and hiding the manual "Mark
  // countersigned" flip from producers even if the org later switched to manual (which
  // would otherwise strand the order against the DB gate). Legacy/null snapshots fall
  // back to the live org setting.
  const orderMode = (order?.issue_snapshot as { countersign_mode?: string } | null)?.countersign_mode;
  const effectiveMode = orderMode ?? countersignMode.data?.mode ?? "manual";
  const canSign = order
    ? canArtistSign({
        canManage,
        status: order.status,
        mode: effectiveMode,
        isLinkedArtist,
      })
    : false;

  // A shared sample's seeded orders have no stored PDF: an issued one is rendered on the
  // fly (the persisting-nothing preview) instead of read from storage.
  const inSample = isSampleOrg(currentOrg);
  const sampleViewable = inSample && (order?.status === "issued" || order?.status === "countersigned");
  const hasPdf = !!order?.pdf_path || sampleViewable;

  // Signed URL for the embedded PDF. Lives 3600s server-side; refresh well
  // before expiry (staleTime 45min). Only fetched once the order is loaded and
  // actually has a rendered PDF (draft orders have none).
  const pdfUrl = useQuery({
    queryKey: ["hire-orders", "pdf-url", id, inSample ? "preview" : "stored"],
    enabled: !!id && hasPdf && !!orgId,
    staleTime: 45 * 60 * 1000,
    queryFn: async () => {
      return viewedOrderSrc(await invokeHireOrderAction(supabase, viewOrderRequest(inSample, orgId, id ?? "")));
    },
  });

  const markSeen = useMarkHireOrderSeen();
  // Stamp `viewed_at` the first time the linked artist opens an issued or
  // countersigned order. Guarded on all four conditions inside the body, not
  // by the dependency array: once the mutation succeeds it busts the
  // hire-orders domain, `order.viewed_at` comes back non-null on the refetch,
  // and the `viewed_at == null` check is what stops a second fire -- not the
  // deps changing. Never runs for a producer/admin viewer (isLinkedArtist is
  // false for them) or for a draft/ready/void order.
  useEffect(() => {
    if (!order || !isLinkedArtist) return;
    if (order.status !== "issued" && order.status !== "countersigned") return;
    if (order.viewed_at != null) return;
    markSeen.mutate(order.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, order?.status, order?.viewed_at, isLinkedArtist]);

  // The panel must not sit on the Skeleton forever: fold both known failure
  // modes into one flag — a genuine query error (edge 500) AND the permanently
  // -disabled case where a super-admin has no current org selected (org_id
  // resolves to "", so the query never even attempts the fetch and would
  // otherwise never leave isLoading===false / data===undefined).
  const pdfUrlError = pdfUrl.isError || (hasPdf && !orgId);

  function handleDownload() {
    if (!order) return;
    void (async () => {
      openViewedOrder(await action.mutateAsync(viewOrderRequest(inSample, orgId, order.id)));
    })().catch(() => {
      /* useHireOrderAction toasts the failure */
    });
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_312px]">
          <Skeleton className="h-[600px] w-full" />
          <div className="space-y-4">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        <Button variant="secondary" size="sm" className="mb-4 -ml-2" onClick={() => navigate(-1)}>
          <ArrowLeft className="mr-1 h-4 w-4" /> {t("common.back")}
        </Button>
        <Alert variant="destructive">
          <AlertTitle>{t("detailPage.loadErrorTitle")}</AlertTitle>
          <AlertDescription>
            {(error as Error)?.message ??
              t("detailPage.loadErrorBody")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // Electronic-mode orders complete via the artist's in-app signature (consent +
  // audit row + signed PDF), so the manual "Mark countersigned" one-click flip is
  // hidden for managers in that mode — it would bypass the whole e-sign trail. Keyed
  // off the order's issue-time mode (see effectiveMode above), not the live setting.
  const isElectronic = effectiveMode === "electronic";

  return <HireOrderDetail order={order} canManage={canManage} canSign={canSign} orgId={orgId} inSample={inSample}
    canManageCountersign={canManageCountersign}
    isElectronic={isElectronic}
    navigateBack={() => navigate(-1)}
    onEdit={() => navigate(ROUTES.HIRE_ORDER_EDIT.replace(":id", order.id))}
    onDownload={handleDownload}
    downloadBusy={action.isPending}
    onCountersign={() => countersign.mutate(order.id)}
    countersignBusy={countersign.isPending}
    pdfUrl={pdfUrl.data ?? null}
    pdfUrlLoading={pdfUrl.isLoading}
    pdfUrlError={pdfUrlError}
    hasPdf={hasPdf}
  />;
}

interface DetailProps {
  order: HireOrderRow;
  canManage: boolean;
  canManageCountersign: boolean;
  canSign: boolean;
  orgId: string;
  /** Shared read-only sample workspace: no in-place edits. */
  inSample?: boolean;
  isElectronic: boolean;
  navigateBack: () => void;
  onEdit: () => void;
  onDownload: () => void;
  downloadBusy: boolean;
  onCountersign: () => void;
  countersignBusy: boolean;
  pdfUrl: string | null;
  pdfUrlLoading: boolean;
  pdfUrlError: boolean;
  hasPdf: boolean;
}

/** The loaded-state body — split out so the page shell handles loading/error
 *  and this renders the header + document grid for a known-good order. */
function HireOrderDetail({
  order, canManage, canManageCountersign, canSign, orgId, inSample = false, isElectronic, navigateBack, onEdit, onDownload, downloadBusy,
  onCountersign, countersignBusy, pdfUrl, pdfUrlLoading, pdfUrlError, hasPdf,
}: DetailProps) {
  const { t, i18n } = useTranslation("hireOrdersPages");
  const [signOpen, setSignOpen] = useState(false);
  const data = (order.data ?? {}) as OrderData;
  // The order's own name first: it is what the PDF prints and what an in-place edit changes.
  const artistName = snap(data, "artist_name") || order.artists?.name || t("common.unknownArtist");
  const email = snap(data, "recipient_email");
  const venue = snap(data, "venue");
  const dateStr = snap(data, "date");
  const durationRaw = snap(data, "duration_min");
  const duration = durationRaw ? t("common.minutes", { value: durationRaw }) : null;
  const sessions = snap(data, "sessions") || null;
  const fee = order.fee_amount != null ? formatMoney(order.fee_amount, order.fee_currency, i18n.language) : null;

  const inline = useInlineOrderEdit(
    {
      id: order.id, status: order.status, data: order.data,
      fee_currency: order.fee_currency, updated_at: order.updated_at,
    },
    canManage && !inSample,
  );
  const isOpenStatus = order.status === "draft" || order.status === "ready";
  // Managers only: an artist reading their own contract gets no "void it" advice.
  const mismatches = canManage && order.status !== "void"
    ? orderMismatches(data, {
        artistName: order.artists?.name ?? null,
        venue: order.show_dates?.venue ?? null,
        date: order.show_dates?.date ?? null,
      })
    : [];

  function field(
    key: InlineEditKey, label: string, display: ReactNode,
    type: "text" | "email" | "date" | "number" = "text", alignEnd = false,
    shown?: string,
  ) {
    // The input starts from what the field shows (a linked fallback included); saving
    // that unchanged writes nothing.
    const initial = shown ?? snapValue(data, key);
    return (
      <InlineEditField
        label={label}
        value={initial}
        display={display}
        type={type}
        step={key === "duration_min" ? "1" : key === "fee" ? "0.01" : undefined}
        editable={inline.editable}
        editing={inline.editingKey === key}
        saving={inline.saving}
        onStartEdit={() => inline.setEditingKey(key)}
        onCancel={() => inline.setEditingKey(null)}
        onSave={(raw) => inline.save(key, raw, "manual", initial)}
        alignEnd={alignEnd}
      />
    );
  }

  const subtitleParts = [
    <Token key="no">{order.order_no}</Token>,
    artistName,
    venue,
    dateStr ? <span key="date" className="tabular-nums">{formatDateDMY(dateStr)}</span> : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-2 min-w-0">
          <IconTooltip label={t("common.goBack")}>
            <Button variant="ghost" size="icon" className="mt-0.5 shrink-0" onClick={navigateBack} aria-label={t("common.goBack")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </IconTooltip>
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="font-display text-xl text-foreground">{t("detailPage.title")}</h1>
              <HireOrderStatusBadge status={order.status} />
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
              {subtitleParts.map((part, i) => (
                <span key={i} className="flex items-center gap-x-1.5">
                  {i > 0 && <span aria-hidden="true">·</span>}
                  {part}
                </span>
              ))}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canManage && (order.status === "draft" || order.status === "ready") && (
            <Button variant="outline" size="sm" onClick={onEdit}>
              {t("detailPage.edit")}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onDownload} disabled={!hasPdf || downloadBusy}>
            <Download className="mr-1 h-4 w-4" /> {t("common.download")}
          </Button>
        </div>
      </div>

      {mismatches.length > 0 && (
        <OrderMismatchNotice>
          <p className="m-0">{isOpenStatus ? t("mismatch.summaryOpen", { count: mismatches.length }) : t("mismatch.summarySent")}</p>
          {mismatches.map((m) => {
            const shown = m.key === "date" ? formatDateDMY(m.linkedValue) : m.linkedValue;
            return (
              <MismatchNote
                key={m.key}
                text={m.key === "artist_name" ? t("mismatch.profileSays", { value: shown }) : t("mismatch.dateSays", { value: shown })}
                action={isOpenStatus && inline.editable ? (
                  <button
                    type="button"
                    disabled={inline.saving}
                    onClick={() => { inline.save(m.key, m.linkedValue, "showflow").catch(() => {}); /* the mutation already shows a toast */ }}
                    className="font-medium text-accent-text underline underline-offset-2"
                  >
                    {t("mismatch.use", { value: shown })}
                  </button>
                ) : undefined}
              />
            );
          })}
        </OrderMismatchNotice>
      )}

      {/* Document + rail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_312px]">
        {/* LEFT: the embedded PDF on a paper-tinted desk */}
        <div className="rounded-xl border border-border bg-well-tint p-3 sm:p-4">
          {!hasPdf ? (
            <div className="flex min-h-[480px] flex-col items-center justify-center gap-2 text-center">
              <FileText className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">{t("detailPage.notIssuedTitle")}</p>
              <p className="max-w-xs text-sm text-muted-foreground">
                {t("detailPage.notIssuedBody")}
              </p>
            </div>
          ) : pdfUrlError ? (
            <div className="flex min-h-[480px] flex-col items-center justify-center gap-2 text-center">
              <FileText className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">{t("detailPage.previewErrorTitle")}</p>
              <p className="max-w-xs text-sm text-muted-foreground">
                {t("detailPage.previewErrorBody")}
              </p>
            </div>
          ) : pdfUrlLoading || !pdfUrl ? (
            <Skeleton className="h-[600px] w-full rounded-card" />
          ) : (
            <iframe
              title={t("detailPage.iframeTitle")}
              src={pdfUrl}
              className="h-[600px] w-full rounded-card border border-border bg-background lg:h-[720px]"
            />
          )}
          {canSign && (
            <div className="mt-3 rounded-card border border-accent-200 bg-accent-tint p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-accent-text">{t("detailPage.needsSignatureTitle")}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {t("detailPage.needsSignatureBody")}
                  </p>
                </div>
                <Button className="shrink-0" onClick={() => setSignOpen(true)}>
                  {t("detailPage.countersign")}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: status rail */}
        <aside className="space-y-4">
          <Card>
            <CardContent className="space-y-4">
              <OrderTimeline
                status={order.status}
                createdAt={order.created_at}
                issuedAt={order.issued_at}
                seenAt={order.viewed_at}
                countersignedAt={order.countersigned_at}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-1">
              {/* eslint-disable-next-line no-restricted-syntax -- 12px + tracking-wide card-header caption, not the 11px Eyebrow pattern */}
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("detailPage.recipient")}</h3>
              <div className="text-sm font-medium text-foreground">{field("artist_name", t("slideOver.artist"), artistName, "text", false, snap(data, "artist_name") || order.artists?.name || "")}</div>
              {(email || inline.editable) && (
                <div className="text-sm text-muted-foreground break-words">{field("recipient_email", t("slideOver.email"), email || t("common.notSet"), "email")}</div>
              )}
              {/* Editable here too; read-only visitors see them in the header line. */}
              {inline.editable && (
                <>
                  <div className="pt-2 text-sm text-foreground">
                    <span className="block text-xs text-muted-foreground">{t("slideOver.venue")}</span>
                    {field("venue", t("slideOver.venue"), venue || t("common.notSet"))}
                  </div>
                  <div className="text-sm tabular-nums text-foreground">
                    <span className="block text-xs text-muted-foreground">{t("slideOver.date")}</span>
                    {field("date", t("slideOver.date"), dateStr ? formatDateDMY(dateStr) : t("common.notSet"), "date")}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-5">
              <OrderFactsRail
                fee={fee}
                duration={duration}
                sessions={sessions}
                editors={inline.editable ? {
                  fee: field("fee", t("factsRail.fee"), fee ?? t("common.notSet"), "number", true,
                    // An order can carry fee_amount with no data.fee: start from the amount shown.
                    snapValue(data, "fee") || (order.fee_amount != null ? String(order.fee_amount) : "")),
                  duration: field("duration_min", t("factsRail.duration"), duration ?? t("common.notSet"), "number", true),
                  sessions: field("sessions", t("factsRail.sessions"), sessions ?? t("common.notSet"), "text", true),
                } : undefined}
              />
              <PrimaryAction
                canManage={canManage}
                canManageCountersign={canManageCountersign}
                status={order.status}
                isElectronic={isElectronic}
                hasPdf={hasPdf}
                onDownload={onDownload}
                downloadBusy={downloadBusy}
                onCountersign={onCountersign}
                countersignBusy={countersignBusy}
              />
            </CardContent>
          </Card>
        </aside>
      </div>
      {canSign && (
        <SignHireOrderDialog orderId={order.id} orgId={orgId} open={signOpen} onOpenChange={setSignOpen} />
      )}
    </div>
  );
}

interface ActionProps {
  canManage: boolean;
  canManageCountersign: boolean;
  status: string;
  isElectronic: boolean;
  hasPdf: boolean;
  onDownload: () => void;
  downloadBusy: boolean;
  onCountersign: () => void;
  countersignBusy: boolean;
}

/** The role- and status-driven primary control in the rail. Producers/admins
 *  can mark an issued order countersigned in MANUAL mode (and see a confirmation
 *  once done); in electronic mode that manual flip is withheld — the order must
 *  be completed by the artist's in-app signature, so a manager sees only a hint.
 *  The linked artist's own signing affordance lives in the strip directly under
 *  the document (see `canSign` in `HireOrderDetail`), not here, so a signer never
 *  reaches this component's branches -- it falls through to the plain download
 *  control below like any other non-manager viewer. `canManageCountersign` gates
 *  the Mark-countersigned action itself, on top of the broad producer/admin split. */
function PrimaryAction({
  canManage, canManageCountersign, status, isElectronic, hasPdf, onDownload, downloadBusy, onCountersign, countersignBusy,
}: ActionProps) {
  const { t } = useTranslation("hireOrdersPages");
  if (canManage && status === "issued") {
    // Electronic mode: the artist completes the order in-app; no manual flip.
    if (isElectronic) {
      return <p className="text-sm text-muted-foreground">{t("detailPage.awaitingArtistSignature")}</p>;
    }
    return (
      <Button className="w-full" onClick={onCountersign} disabled={countersignBusy || !canManageCountersign}
        title={canManageCountersign ? undefined : t("detailPage.noPermissionCountersign")}>
        {t("common.markCountersigned")}
      </Button>
    );
  }
  if (canManage && status === "countersigned") {
    return (
      <div className="flex items-center gap-2 rounded-card border border-[var(--green-600-a30)] bg-[var(--green-100)] px-3 py-2 text-sm font-medium text-[var(--green-600)]">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        {t("detailPage.countersignedByArtist")}
      </div>
    );
  }
  if (!canManage) {
    return (
      <Button className="w-full" onClick={onDownload} disabled={!hasPdf || downloadBusy}>
        <Download className="mr-1 h-4 w-4" /> {t("detailPage.downloadPdf")}
      </Button>
    );
  }
  // Producer/admin on a draft/ready/void order: no primary action here.
  return null;
}
