import { useTranslation } from "react-i18next";
import { Bell, Check, FileText, Inbox, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow } from "@/components/ui/eyebrow";
import { StatusPill } from "@/components/ui/status-pill";
import { JUST_NOW_MS, useJustArrived } from "@/hooks/useJustArrived";
import { canUndoFeedRow, type FeedKind, type FeedRow } from "@/lib/autopilot/today";
import { feedRowText } from "./feedRowText";
import { anchorProps } from "@/lib/demo/anchors";

interface DoneForYouFeedProps {
  feed: FeedRow[];
  /** `TodayModel.producerConfirmation` — a yes is only a hold until a producer
   *  books it, so the row must not claim a booking. */
  producerConfirmation: boolean;
  /** This viewer's `confirm_bookings` right. Decides both whether a said-yes row
   *  is addressed to them and whether its Undo (which cancels bookings) is theirs
   *  to press. */
  canBook: boolean;
  /** This viewer's `run_offer_engine` right. Undoing an "ask" row withdraws
   *  offers, which is the same right the ask itself needed. */
  canAsk: boolean;
  /** Weekday the feed's lookback window starts, e.g. "Friday". */
  sinceLabel: string;
  onAction: (row: FeedRow) => void;
}

const KIND_ICON: Record<FeedKind, LucideIcon> = {
  ask: Inbox,
  book: Check,
  draft: FileText,
  notify: Bell,
};

const KIND_TINT: Record<FeedKind, { bg: string; fg: string }> = {
  ask: { bg: "bg-accent-tint", fg: "text-accent-text" },
  book: { bg: "bg-[var(--green-100)]", fg: "text-[var(--green-600)]" },
  draft: { bg: "bg-well-tint", fg: "text-muted-foreground" },
  notify: { bg: "bg-[var(--amber-100)]", fg: "text-[var(--amber-600)]" },
};

/**
 * "Done for you since {{day}}" feed (prototype lines 240-253). Each row's
 * text is rendered through `feedRowText` above, from the structured values
 * `fetchAutopilotFeed` (src/data/autopilot.ts) returns via the pure
 * `computeToday` — fully localized, not baked English (finding 6).
 *
 * A row that appears while the board is open arrives visibly: it slides in
 * with an accent wash for `ARRIVAL_MS` and carries a "Just now" pill for
 * `JUST_NOW_MS` (see `useJustArrived`). Rows present on first render do not.
 */
export function DoneForYouFeed({
  feed,
  producerConfirmation,
  canBook,
  canAsk,
  sinceLabel,
  onAction,
}: DoneForYouFeedProps) {
  const { t } = useTranslation("today");
  const rowIds = feed.map((row) => row.id);
  const moving = useJustArrived(rowIds);
  const fresh = useJustArrived(rowIds, JUST_NOW_MS);

  return (
    <div {...anchorProps("today.feed")} className="overflow-hidden rounded-card border border-border bg-card">
      <div className="flex items-center gap-2.5 border-b border-border px-[18px] py-3.5">
        <Eyebrow className="flex-1">
          {t("feed.title", { day: sinceLabel })}
        </Eyebrow>
        <span className="text-caption tabular-nums text-[var(--text-faint)]">{feed.length}</span>
      </div>
      {feed.map((row) => {
        const Icon = KIND_ICON[row.kind];
        const tint = KIND_TINT[row.kind];
        return (
          <div
            key={row.id}
            data-feed-row
            // Only a row that just arrived carries ids, so a demo cue rings the row it
            // produced, not an older row about the same booking.
            {...anchorProps("today.feedRow", fresh.has(row.id) ? row.bookingIds : [])}
            className={cn(
              "flex items-center gap-3.5 border-b border-border px-[18px] py-3 last:border-b-0",
              moving.has(row.id) && "arrive",
            )}
          >
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                tint.bg,
                tint.fg,
              )}
            >
              <Icon className="h-[11px] w-[11px]" />
            </span>
            {/* A div, not a p: the pill (a Badge) renders a div, which may not
                sit inside a paragraph. */}
            <div className="m-0 flex-1 text-control leading-[19px]">
              {feedRowText(t, row, { producerConfirmation, canBook })}
              {/* Inline at the end of the sentence rather than its own flex
                  column, so on a narrow screen it wraps under the text instead
                  of squeezing the sentence into a sliver. */}
              {fresh.has(row.id) && (
                <span className="ml-2 inline-block whitespace-nowrap align-middle">
                  <StatusPill tone="accent">{t("feed.justNow")}</StatusPill>
                </span>
              )}
            </div>
            <span className="shrink-0 text-caption tabular-nums text-[var(--text-faint)]">{row.at}</span>
            <button
              type="button"
              onClick={() => onAction(row)}
              className="shrink-0 border-0 bg-transparent p-0 text-control font-medium text-accent-text"
            >
              {row.affordance === "undo" && canUndoFeedRow(row.kind, { canBook, canAsk })
                ? t("feed.undo")
                : t("feed.review")}
            </button>
          </div>
        );
      })}
    </div>
  );
}
