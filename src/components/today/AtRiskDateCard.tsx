import { Trans, useTranslation } from "react-i18next";
import { Term } from "@/components/help/Term";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { StatusDot } from "@/components/ui/status-dot";
import { StatusPill } from "@/components/ui/status-pill";
import { TONES } from "@/components/ui/tones";
import { cn } from "@/lib/utils";
import type { AtRiskDate } from "@/lib/autopilot/today";
import { DateRail } from "./DateRail";
import { joinNames } from "./joinNames";
import { anchorProps } from "@/lib/demo/anchors";

interface AtRiskDateCardProps {
  item: AtRiskDate;
  /** "19:00" — the org's offer digest hour, formatted. */
  askTimeLabel: string;
  /** This viewer's `run_offer_engine` right. Opening the next cast IS running the
   *  offer engine, and `open-offer-tier` enforces the same capability at the edge,
   *  so a producer whose org revoked it must not be handed that button as the
   *  card's primary action: pressing it can only 403. They keep "Open the date",
   *  which is a read they are allowed, and the date's own sheet gates its actions. */
  canAsk: boolean;
  /** This viewer's `confirm_bookings` right. Without it, "Pick the people
   *  yourself" is a dead end — the date's sheet disables every booking control
   *  for the same reason — so the card says an admin has to take the date rather
   *  than offering a choice this viewer cannot carry out. */
  canBook: boolean;
  onOpenNextCast: (item: AtRiskDate) => void;
  onOpenDate: (item: AtRiskDate) => void;
  /** The card turned up while the board was open (`useJustArrived` in
   *  `TodayPage`): it slides in and its body washes in the accent colour. */
  arriving?: boolean;
  /** Show the "Just now" pill next to the badge. Outlives `arriving`, see
   *  `JUST_NOW_MS`. */
  justNow?: boolean;
}

interface ResolutionOption {
  key: string;
  title: string;
  note: string;
  buttonLabel: string;
  onClick: () => void;
}

/**
 * The hero at-risk card (prototype lines 168-207): three resolution options
 * in the design, but only two are wired here. The middle option ("Run the
 * show with N fewer") is deliberately omitted — there is no per-date slot
 * override anywhere in this system (`showSlots` and the DB's
 * `compute_show_date_status` trigger both read only `shows.main_cast_slots`),
 * so the button would silently do nothing. Flagged to the owner as a product
 * gap, not solved here.
 *
 * When there is no next-tier cast to open (`item.nextCastName` is null —
 * either every tier is already open, or the next tier has no cast assigned),
 * only "Pick the people yourself" renders, promoted to the recessed/primary
 * treatment so the card never shows a gap or a dead row.
 *
 * `item.exhausted` (finding 2 in the Today board review) is true only when
 * BOTH `hasUnopenedTier` is false AND `unaskedEligibleCount` is 0 — i.e.
 * there is genuinely no further tier to open AND no eligible artist left
 * unasked. `nextCastName` is mathematically already null whenever that's
 * true (it is only ever set from a not-yet-opened tier), so the "Open it up
 * to X" option was already hidden by coincidence; `!item.exhausted` below
 * makes that explicit and defensive rather than relying on the coincidence.
 * The body copy and the "pick yourself" note also switch to exhausted-aware
 * text so the card stops implying Autopilot could still surface a candidate,
 * or that the roster still has someone free, when it does not.
 */
export function AtRiskDateCard({
  item,
  askTimeLabel,
  canAsk,
  canBook,
  onOpenNextCast,
  onOpenDate,
  arriving = false,
  justNow = false,
}: AtRiskDateCardProps) {
  const { t, i18n } = useTranslation("today");

  const options: ResolutionOption[] = [];
  if (canAsk && !item.exhausted && item.nextCastName) {
    options.push({
      key: "openCast",
      title: t("atRisk.openCastTitle", { castName: item.nextCastName }),
      note: t("atRisk.openCastNote", { count: item.nextCastFreeCount, time: askTimeLabel }),
      buttonLabel: t("atRisk.doThis"),
      onClick: () => onOpenNextCast(item),
    });
  }
  const nobodyFreeEither = item.exhausted && item.rosterFreeCount === 0;
  // Picking the cast by hand IS booking, so a viewer without `confirm_bookings`
  // cannot do it. Offering it anyway sends them to a sheet where every booking
  // control is disabled; name the admin instead and keep the date openable, which
  // is a read they are allowed.
  options.push(
    canBook
      ? {
          key: "pickYourself",
          title: t("atRisk.pickYourselfTitle"),
          note: nobodyFreeEither
            ? t("atRisk.pickYourselfExhaustedNote")
            : t("atRisk.pickYourselfNote", { total: item.rosterCount, free: item.rosterFreeCount }),
          buttonLabel: t("atRisk.openDate"),
          onClick: () => onOpenDate(item),
        }
      : {
          key: "adminNeeded",
          title: t("atRisk.adminNeededTitle"),
          note: t("atRisk.adminNeededNote"),
          buttonLabel: t("atRisk.openDate"),
          onClick: () => onOpenDate(item),
        },
  );

  return (
    <div
      {...anchorProps("today.atRisk", [item.showDateId])}
      className={cn(
        "flex items-stretch overflow-hidden rounded-card border border-border bg-card shadow-elev3",
        arriving && "arrive-slide",
      )}
    >
      <DateRail dateKey={item.date} daysOut={item.daysOut} tone="amber" />
      <div className={cn("flex min-w-0 flex-1 items-start gap-4 p-5", arriving && "arrive-wash")}>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Eyebrow tone="waiting">
              <Trans
                t={t}
                i18nKey="atRisk.badge"
                count={item.placesEmpty}
                values={{ count: item.placesEmpty }}
                components={{ term: <Term term="atRisk">{null}</Term> }}
              />
            </Eyebrow>
            {justNow && (
              <span className="shrink-0 whitespace-nowrap">
                <StatusPill tone="accent">{t("feed.justNow")}</StatusPill>
              </span>
            )}
          </div>
          <p className="m-0 text-title-sm font-semibold tracking-[-0.2px]">
            {item.title} · {item.where}
          </p>
          {item.lapsedOffers && (
            // Why the date is short: an offer ran out unanswered. Risk tone,
            // because that place is open again and the date is now at risk.
            <p className={cn("m-0 mt-1 flex items-start gap-2 text-control font-medium", TONES.risk.fg)}>
              <StatusDot tone="risk" className="mt-1.5" />
              <span>
                {t("atRisk.lapsed", {
                  count: item.lapsedOffers.names.length,
                  time: item.lapsedOffers.at,
                  names: joinNames(item.lapsedOffers.names, i18n.language),
                })}
              </span>
            </p>
          )}
          <p className="m-0 mt-2 text-sm leading-[21px]">
            {/* "a decision only you can make" is only true for a viewer who can
                actually make it; without `confirm_bookings` the decision is an
                admin's. */}
            {t(
              item.exhausted
                ? canBook ? "atRisk.exhaustedBody" : "atRisk.exhaustedBodyAdmin"
                : canBook ? "atRisk.body" : "atRisk.bodyAdmin",
              { count: item.placesEmpty, days: item.daysOut },
            )}
          </p>
          <div className="mt-3.5 flex flex-col gap-2">
            {options.map((opt, i) => (
              <div
                key={opt.key}
                className={cn(
                  "flex items-center gap-3 rounded-control border border-border p-3.5",
                  i === 0 && "bg-well-tint",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-control font-semibold">{opt.title}</p>
                  <p className="m-0 mt-0.5 text-control text-muted-foreground">{opt.note}</p>
                </div>
                <Button
                  size="sm"
                  variant={i === 0 ? "default" : "secondary"}
                  onClick={opt.onClick}
                  className="shrink-0"
                >
                  {opt.buttonLabel}
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
