import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight, Mail } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CountChip } from "@/components/ui/count-chip";
import { StatusPill } from "@/components/ui/status-pill";
import { Metric } from "@/components/ui/metric";
import { useAuth } from "@/features/auth/AuthContext";
import { isDemoOrg } from "@/features/demo/demoAccess";
import { useCapturedSends } from "@/hooks/useDemo";
import type { CapturedSend } from "@/data/demo";
import { DEMO_SHOW_SEND_EVENT, pickSendToShow, type DemoShowSendDetail } from "@/lib/demo/events";
import { formatTimeIn } from "@/lib/dates";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { anchorProps } from "@/lib/demo/anchors";
import { prepareCapturedHtml } from "@/lib/demo/capturedHtml";

const SEEN_KEY_PREFIX = "showflow.demo.outboxSeen.";

/** The newest send the rep has already looked at, per org, for this tab session. */
function readSeen(orgId: string | null): string | null {
  if (!orgId) return null;
  try {
    return sessionStorage.getItem(SEEN_KEY_PREFIX + orgId);
  } catch {
    return null;
  }
}

function writeSeen(orgId: string, value: string): void {
  try {
    sessionStorage.setItem(SEEN_KEY_PREFIX + orgId, value);
  } catch {
    /* private mode or blocked storage: the count just resets on reload */
  }
}

const isNewer = (send: CapturedSend, seenAt: string | null) =>
  seenAt === null || Date.parse(send.created_at) > Date.parse(seenAt);

/** The demo outbox: every email/PDF the org's send-divert captured (newest first), so a
 *  rep can show "the artist just got this" without a real message ever going out.
 *
 *  The query runs for the whole demo session (not only while the dialog is open) so the
 *  trigger can carry a count of sends the rep has not looked at yet. "Looked at" is the
 *  newest captured `created_at` at the moment the outbox (or a preview) was opened: a
 *  server timestamp, so client clock skew can never hide a send. Kept in sessionStorage
 *  per org.
 *
 *  A row opens the captured HTML in an `<iframe sandbox="">`: no scripts, no same origin,
 *  so captured markup can never run code in the app. The rail's "Open the email" toast
 *  action asks for the issued order's send through DEMO_SHOW_SEND_EVENT, falling
 *  back to the newest send when no subject names the order. */
export function DemoOutbox() {
  const { currentOrg } = useAuth();
  const { t } = useTranslation("demo");
  const orgId = isDemoOrg(currentOrg) ? currentOrg?.id ?? null : null;
  const [open, setOpen] = useState(false);
  // The previewed send outlives `previewOpen` so the dialog keeps its content while it
  // animates closed (clearing it on close flashed an empty "(no subject)" shell).
  const [preview, setPreview] = useState<CapturedSend | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { data: sends = [], isLoading, refetch } = useCapturedSends(orgId);

  const [seenAt, setSeenAt] = useState<string | null>(() => readSeen(orgId));
  // Rows that were new when the outbox opened keep their "New" mark while it is open,
  // even though opening already cleared the trigger's count.
  const [newSince, setNewSince] = useState<string | null>(seenAt);
  const [prevOrgId, setPrevOrgId] = useState(orgId);
  if (orgId !== prevOrgId) {
    setPrevOrgId(orgId);
    const stored = readSeen(orgId);
    setSeenAt(stored);
    setNewSince(stored);
  }

  const markSeen = useCallback(
    (list: CapturedSend[]) => {
      if (!orgId || list.length === 0) return;
      const newest = list.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
      writeSeen(orgId, newest.created_at);
      setSeenAt(newest.created_at);
    },
    [orgId],
  );

  useEffect(() => {
    if (!orgId) return;
    const showSend = async (orderNo?: string | null) => {
      const { data } = await refetch();
      const list = data ?? [];
      const send = pickSendToShow(list, orderNo);
      if (!send) return;
      setPreview(send);
      setPreviewOpen(true);
      markSeen(list);
    };
    const onEvent = (e: Event) => void showSend((e as CustomEvent<DemoShowSendDetail | null>).detail?.orderNo);
    window.addEventListener(DEMO_SHOW_SEND_EVENT, onEvent);
    return () => window.removeEventListener(DEMO_SHOW_SEND_EVENT, onEvent);
  }, [orgId, refetch, markSeen]);

  const newCount = sends.filter((s) => isNewer(s, seenAt)).length;

  const onOpenChange = (next: boolean) => {
    if (next) setNewSince(seenAt);
    setOpen(next);
    markSeen(sends);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline" className="gap-1.5" {...anchorProps("demo.outbox")}>
            <Mail className="h-3.5 w-3.5" /> {t("outbox.open")}
            {newCount > 0 && (
              <>
                <CountChip active>{newCount}</CountChip>
                <span className="sr-only">{t("outbox.newCount", { count: newCount })}</span>
              </>
            )}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("outbox.title")}</DialogTitle>
            <DialogDescription>{t("outbox.subtitle")}</DialogDescription>
          </DialogHeader>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t("outbox.loading")}</p>
          ) : sends.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("outbox.empty")}</p>
          ) : (
            <ul className="-mx-2 max-h-[60vh] overflow-y-auto">
              {sends.map((s) => {
                const subject = s.subject ?? t("outbox.noSubject");
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      disabled={!s.preview_html}
                      onClick={() => {
                        setPreview(s);
                        setPreviewOpen(true);
                        markSeen(sends);
                      }}
                      className="group flex w-full items-center gap-3 rounded-control px-2 py-2 text-left hover:bg-hover-tint focus-visible:bg-hover-tint focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      {/* eslint-disable-next-line no-restricted-syntax -- badge kind label, not a standard 11px/1.6px eyebrow */}
                      <Badge variant="outline" className="shrink-0 uppercase">
                        {s.kind}
                      </Badge>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-control font-medium text-foreground">{subject}</span>
                        <span className="block truncate text-xs text-muted-foreground">{s.to_label}</span>
                      </span>
                      {isNewer(s, newSince) && <StatusPill tone="accent">{t("outbox.new")}</StatusPill>}
                      <Metric className="shrink-0 text-xs text-muted-foreground">{formatTimeIn(s.created_at, DEFAULT_TIME_ZONE)}</Metric>
                      {s.preview_html && (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent
          className="flex max-h-[90vh] max-w-3xl flex-col gap-3"
          // Radix would focus the first tabbable child, which is the iframe, and key events
          // inside it never reach the dialog: Escape would stop closing it. Focus the
          // dialog itself instead.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
        >
          <DialogHeader className="pr-6 text-left">
            <DialogTitle className="truncate leading-snug">{preview?.subject ?? t("outbox.noSubject")}</DialogTitle>
            <DialogDescription className="truncate">
              {t("outbox.to", { to: preview?.to_label ?? "" })}
            </DialogDescription>
          </DialogHeader>
          {preview?.preview_html && (
            <iframe
              title={preview.subject ?? t("outbox.noSubject")}
              // No scripts and no same origin, so captured markup can never run in the app.
              // Popups are allowed so the email's buttons (View and download, Sign) open
              // in a new tab as a normal page.
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              srcDoc={prepareCapturedHtml(preview.preview_html, window.location.origin)}
              className="h-[70vh] w-full rounded-card border-[0.5px] border-border [color-scheme:light]"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
