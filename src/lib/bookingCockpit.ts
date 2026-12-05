// Pure helpers for the per-date booking cockpit (Milestone E).
// Consumed by the cockpit components in Task 19: funnel counts, the "up next"
// action pills, and per-tier fill counts. No Supabase or React imports here.

import type { TFunction } from "i18next";
import { hh, type BookingFlow, type FlowTimes } from "./bookingFlow";
import { formatDateWithWeekday } from "./dates";

type BookingT = TFunction<"bookingCopy">;

export interface FunnelCounts {
  offered: number;
  accepted: number;
  confirmedMain: number;
  confirmedUnderstudy: number;
}

export function computeFunnel(
  bookings: Array<{ status: string; is_understudy: boolean }>,
): FunnelCounts {
  const active = bookings.filter((b) => b.status !== "cancelled");
  return {
    offered: active.length,
    accepted: active.filter((b) => b.status === "soft_booked" || b.status === "confirmed").length,
    confirmedMain: active.filter((b) => b.status === "confirmed" && !b.is_understudy).length,
    confirmedUnderstudy: active.filter((b) => b.status === "confirmed" && b.is_understudy).length,
  };
}

export interface UpNextItem {
  /** Structured discriminant so consumers can route items (e.g. fold `expiry`
   *  into the header status) without matching the human-readable `text`. */
  kind: "digest" | "expiry" | "escalate" | "direct";
  tone: "violet" | "amber" | "neutral";
  text: string;
}

// The booking engine is Berlin-anchored (digest hours, expiry windows), so the expiry
// pill must show the Berlin-local calendar day: an offer expiring 23:30 UTC is already
// the next day in Berlin. en-CA formats as YYYY-MM-DD, which formatDateWithWeekday
// parses timezone-safely.
const berlinDayKey = (iso: string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));

export function computeUpNext(args: {
  flow: BookingFlow;
  times: FlowTimes;
  pendingCount: number;
  nextExpiry: string | null;
  hasOpenTier: boolean;
  t: BookingT;
}): UpNextItem[] {
  const { flow, times, pendingCount, nextExpiry, hasOpenTier, t } = args;
  if (!flow.artist_acceptance) {
    return [{ kind: "direct", tone: "neutral", text: t("cockpit.upNext.direct") }];
  }
  const items: UpNextItem[] = [];
  if (pendingCount > 0 && flow.offer_delivery === "digest") {
    items.push({ kind: "digest", tone: "violet", text: t("cockpit.upNext.digest", { time: hh(times.offerDigestHour) }) });
  }
  if (pendingCount > 0 && nextExpiry) {
    items.push({
      kind: "expiry",
      tone: "amber",
      text: t("cockpit.upNext.expiry", { count: pendingCount, date: formatDateWithWeekday(berlinDayKey(nextExpiry)) }),
    });
  }
  if (hasOpenTier) {
    items.push({ kind: "escalate", tone: "neutral", text: flow.auto_escalate ? t("cockpit.upNext.escalateOn") : t("cockpit.upNext.escalateOff") });
  }
  return items;
}

export function tierFillCounts(
  bookings: Array<{ status: string; offer_tier: number | null }>,
  tier: number,
): { pending: number; accepted: number } {
  const inTier = bookings.filter((b) => b.offer_tier === tier);
  return {
    pending: inTier.filter((b) => b.status === "suggested").length,
    accepted: inTier.filter((b) => b.status === "soft_booked" || b.status === "confirmed").length,
  };
}

export interface TierAttentionInput {
  showDateId: string;
  date: string;
  program: string | null;
  subProgram: string | null;
  custom: Record<string, unknown> | null;
  slots: { main_cast: number; understudies: number } | null;
  tier: number;
  bookings: Array<{ status: string; offer_tier: number | null; offer_expires_at: string | null }>;
}

export interface TierAttentionItem {
  showDateId: string;
  date: string;
  program: string | null;
  subProgram: string | null;
  custom: Record<string, unknown> | null;
  /** The lowest open ask step on the date. */
  tier: number;
  /** Everyone covering the date: booked, said yes, or asked with the ask still running. */
  filled: number;
  /** The date's main parts. */
  required: number;
  atRisk: boolean;
  expiresSoon: boolean;
  /** Covered only because asks from a later step (above step 1) are out. */
  waitingOnAnswers: boolean;
  /** Running asks from steps above 1. */
  laterAsks: number;
  /** Main parts still open when those later asks are left out. */
  partsOpenWithoutLaterAsks: number;
  /** Main parts that would be open if every ask due within 24h ran out
   *  unanswered: what an "expires soon" card counts, never 0 when it shows. */
  partsAtStake: number;
}

const EXPIRES_SOON_MS = 24 * 60 * 60 * 1000;

/**
 * The at-risk rule, one per show date, shared with the server alert
 * (`supabase/functions/_shared/tierFill.ts`): a date is at risk when the
 * people covering it are fewer than its main parts. Covering counts every
 * non-cancelled booking on the date, whatever the step and whether booked by
 * hand, understudies included: booked, said yes, or asked with the ask still
 * running (an ask past its deadline no longer counts). A date is also flagged
 * when an ask it needs runs out within 24h. A date covered only because a later
 * step's asks are out is returned as `waitingOnAnswers` (the calm card).
 * Dates without slot config are skipped. One item per date, soonest first.
 * Spec: docs/superpowers/specs/2026-12-04-today-at-risk-aligned-design.md
 */
export function computeTierAttention(rows: TierAttentionInput[], now: Date): TierAttentionItem[] {
  const byDate = new Map<string, TierAttentionInput>();
  for (const r of rows) {
    const seen = byDate.get(r.showDateId);
    if (!seen || r.tier < seen.tier) byDate.set(r.showDateId, r);
  }
  const nowMs = now.getTime();
  const items: TierAttentionItem[] = [];
  for (const r of byDate.values()) {
    if (!r.slots) continue;
    const required = r.slots.main_cast;
    const live = (b: TierAttentionInput["bookings"][number]) =>
      b.status === "suggested" && (!b.offer_expires_at || new Date(b.offer_expires_at).getTime() > nowMs);
    const accepted = r.bookings.filter((b) => b.status === "soft_booked" || b.status === "confirmed").length;
    const liveAsks = r.bookings.filter(live);
    const filled = accepted + liveAsks.length;
    const laterAsks = liveAsks.filter((b) => (b.offer_tier ?? 0) > 1).length;
    const atRisk = filled < required;
    const partsOpenWithoutLaterAsks = Math.max(0, required - (filled - laterAsks));
    // An ask running out within 24h only matters when the date needs it: a
    // spare ask on a covered date is no reason to call a human.
    const expiringSoon = liveAsks.filter(
      (b) => !!b.offer_expires_at && new Date(b.offer_expires_at).getTime() - nowMs <= EXPIRES_SOON_MS,
    ).length;
    const partsAtStake = Math.max(0, required - (filled - expiringSoon));
    const expiresSoon = expiringSoon > 0 && partsAtStake > 0;
    const waitingOnAnswers = !atRisk && partsOpenWithoutLaterAsks > 0;
    if (!atRisk && !expiresSoon && !waitingOnAnswers) continue;
    items.push({
      showDateId: r.showDateId, date: r.date, program: r.program, subProgram: r.subProgram,
      custom: r.custom, tier: r.tier, filled, required, atRisk, expiresSoon,
      waitingOnAnswers, laterAsks, partsOpenWithoutLaterAsks, partsAtStake,
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/** Direct-mode dashboard rows: upcoming dates whose confirmed main cast is short. */
export function unfilledMainCastDates(
  dates: Array<{ id: string; date: string; program: string | null; subProgram: string | null; mainSlots: number | null }>,
  confirmedMainByDate: Map<string, number>,
): Array<{ id: string; date: string; program: string | null; subProgram: string | null; mainBooked: number; mainSlots: number }> {
  return dates
    .filter((d) => d.mainSlots != null && (confirmedMainByDate.get(d.id) ?? 0) < d.mainSlots)
    .map((d) => ({
      id: d.id, date: d.date, program: d.program, subProgram: d.subProgram,
      mainBooked: confirmedMainByDate.get(d.id) ?? 0, mainSlots: d.mainSlots as number,
    }));
}

/* ------------------------------------------------------------------------- *
 * Show Date Cockpit + row peek helpers (2026-08 redesign).
 * Pure: no Supabase or React imports. Consumed by CockpitHeader, CockpitRail,
 * and the bookings-row peek.
 * ------------------------------------------------------------------------- */

export interface DatePeekSeg { tone: "confirmed" | "accepted" | "open" }
export interface DatePeek {
  tone: "filled" | "at-risk" | "neutral";
  eyebrowSuffix: "filled" | "at risk" | "open";
  headline: string;
  meter: DatePeekSeg[];
  acceptedWaiting: number;
  openSlots: number;
  confirmable: boolean;
}

/** Slot-meter segment tones (confirmed → accepted → open), the single source
 *  the cockpit header meter and the row-peek meter both render. Clamps its own
 *  inputs so callers may pass raw counts. */
export function slotMeterTones(confirmed: number, accepted: number, total: number): DatePeekSeg["tone"][] {
  const c = Math.min(total, Math.max(0, confirmed));
  const a = Math.min(total - c, Math.max(0, accepted));
  return Array.from({ length: total }, (_, i) => (i < c ? "confirmed" : i < c + a ? "accepted" : "open"));
}

/** Compact summary for the bookings-row peek. Null when the date has no slot config. */
export function computeDatePeek(args: {
  counts: { confirmedMain: number; confirmedUs: number; acceptedMain: number; acceptedUs: number } | null;
  slots: { main_cast: number; understudies: number } | null;
  t: BookingT;
}): DatePeek | null {
  const { slots, t } = args;
  if (!slots) return null;
  const c = args.counts ?? { confirmedMain: 0, confirmedUs: 0, acceptedMain: 0, acceptedUs: 0 };
  const total = slots.main_cast + slots.understudies;
  const confirmed = Math.min(total, c.confirmedMain + c.confirmedUs);
  const accepted = Math.min(total - confirmed, c.acceptedMain + c.acceptedUs);
  const openSlots = Math.max(0, total - confirmed - accepted);
  const openMain = Math.max(0, slots.main_cast - c.confirmedMain - c.acceptedMain);
  const openUs = Math.max(0, slots.understudies - c.confirmedUs - c.acceptedUs);

  const meter: DatePeekSeg[] = slotMeterTones(confirmed, accepted, total).map((tone) => ({ tone }));

  let tone: DatePeek["tone"]; let eyebrowSuffix: DatePeek["eyebrowSuffix"];
  if (confirmed >= total) { tone = "filled"; eyebrowSuffix = "filled"; }
  else if (openSlots > 0) { tone = "at-risk"; eyebrowSuffix = "at risk"; }
  else { tone = "neutral"; eyebrowSuffix = "open"; }

  let headline: string;
  if (confirmed >= total) {
    headline = t("cockpit.peek.allConfirmed", { total });
  } else {
    const parts: string[] = [];
    if (accepted > 0) parts.push(t("cockpit.peek.acceptedWaiting", { count: accepted }));
    if (openMain > 0) parts.push(t("cockpit.peek.mainSlotOpen", { count: openMain }));
    else if (openUs > 0) parts.push(t("cockpit.peek.understudySlotOpen", { count: openUs }));
    headline = parts.length ? parts.join(" · ") : t("cockpit.peek.readyToConfirm");
  }

  return { tone, eyebrowSuffix, headline, meter, acceptedWaiting: accepted, openSlots, confirmable: accepted > 0 };
}

export type HeaderCtaKind = "confirm" | "openTier" | "reviewOffers" | "book" | "none";
export interface HeaderCta { kind: HeaderCtaKind; label: string }

/** The primary booking-workflow action for the cockpit header. The hire-order
 *  terminal is a separate, feature-gated button, so this returns "none" once the
 *  workflow itself is done. */
export function computeHeaderCta(args: {
  artistAcceptance: boolean; acceptedCount: number; confirmedCount: number;
  totalSlots: number | null; currentTierOpen: boolean;
  /** The next tier to offer to, gap-aware (the smallest ladder tier strictly
   *  greater than the highest opened tier) — the caller derives this once and
   *  shares it with the Offers-tab hero + ladder ring, so it stays in lock-step
   *  with a non-contiguous priority set. null once every ladder tier is opened. */
  nextTier: number | null;
  /** Name of the single cast the next tier maps to (owner's RELABEL rule).
   *  Only the `openTier` branch reads this; every other branch is unaffected. */
  nextTierCastName?: string | null;
  t: BookingT;
}): HeaderCta {
  const t = args.t;
  const none: HeaderCta = { kind: "none", label: "" };
  if (args.acceptedCount > 0) return { kind: "confirm", label: t("cockpit.headerCta.confirm", { count: args.acceptedCount }) };
  if (args.totalSlots == null || args.confirmedCount >= args.totalSlots) return none;
  if (!args.artistAcceptance) return { kind: "book", label: t("cockpit.headerCta.book") };
  // A tier is still open awaiting responses — review, don't escalate. Escalation
  // is offered only once the current tier has closed short (matches the offer
  // engine's "escalate when a tier's window closes short" model), so the header
  // can never live-offer a second tier concurrently from one click.
  if (args.currentTierOpen) return { kind: "reviewOffers", label: t("cockpit.headerCta.reviewOffers") };
  if (args.nextTier != null) {
    return { kind: "openTier", label: args.nextTierCastName ? t("cockpit.headerCta.openOffersTo", { name: args.nextTierCastName }) : t("cockpit.headerCta.openTier", { tier: args.nextTier }) };
  }
  return { kind: "reviewOffers", label: t("cockpit.headerCta.reviewOffers") };
}

export interface ActivityItem { iso: string; text: string }

/** Derive a per-date activity feed from real booking + tier timestamps (no new
 *  backend). Newest first, capped at `limit` (default 6). Formatting of `iso`
 *  is left to the consumer to keep this pure and locale-free. */
export function buildActivity(args: {
  bookings: Array<{ status: string; confirmed_at: string | null; artist: { name: string } | null }>;
  openedTiers: Array<{ tier: number; openedAt: string | null; closedAt: string | null }>;
  limit?: number;
  t: BookingT;
}): ActivityItem[] {
  const { t } = args;
  const out: ActivityItem[] = [];
  for (const b of args.bookings) {
    if (b.status === "confirmed" && b.confirmed_at) {
      out.push({ iso: b.confirmed_at, text: t("cockpit.activity.confirmed", { name: b.artist?.name ?? "Artist" }) });
    }
  }
  for (const tier of args.openedTiers) {
    if (tier.openedAt) out.push({ iso: tier.openedAt, text: t("cockpit.activity.tierOpened", { tier: tier.tier }) });
    if (tier.closedAt) out.push({ iso: tier.closedAt, text: t("cockpit.activity.tierClosed", { tier: tier.tier }) });
  }
  out.sort((a, b) => b.iso.localeCompare(a.iso));
  return out.slice(0, args.limit ?? 6);
}

export interface HireFooterState {
  /** Ready to draft the hire order. Mirrors the DB's `fully_filled` (both roles
   *  at capacity) — the same signal the header CTA uses — not a flat sum. */
  ready: boolean;
  remaining: number;
  badgeLabel: string; // "READY" | "N LEFT"
  detail: string;
}

/**
 * State for the persistent hire-order footer. `ready` follows the DB's
 * `fully_filled` definition (each role independently meets capacity), so it can
 * never green-light "Generate" while, say, main cast is over-confirmed but
 * understudies are short. `remaining` is per-role too, not a flat total.
 */
export function computeHireFooter(args: {
  status: string | null;
  slots: { main_cast: number; understudies: number } | null;
  confirmedMain: number;
  confirmedUnderstudy: number;
  t: BookingT;
}): HireFooterState {
  const { slots, t } = args;
  const ready = args.status === "fully_filled";
  const total = slots ? slots.main_cast + slots.understudies : 0;
  const remaining = slots
    ? Math.max(0, slots.main_cast - args.confirmedMain) +
      Math.max(0, slots.understudies - args.confirmedUnderstudy)
    : 0;
  return {
    ready,
    remaining,
    badgeLabel: ready ? t("cockpit.hireFooter.ready") : t("cockpit.hireFooter.left", { count: remaining }),
    detail: ready
      ? t("cockpit.hireFooter.detailReady")
      : t("cockpit.hireFooter.detailWaiting", { remaining, total }),
  };
}

export interface PagerPosition {
  index: number; // 1-based position of the active id in the list
  total: number;
  prevId: string | null; // null at the first item
  nextId: string | null; // null at the last item
}

/** Position of `activeId` within an ordered list of ids, for the cockpit's
 *  prev/next pager. Null when there is no active id or it is not in the list
 *  (e.g. the open date was filtered out) — the caller then hides the pager. */
export function pagerPosition(ids: string[], activeId: string | null): PagerPosition | null {
  if (!activeId) return null;
  const i = ids.indexOf(activeId);
  if (i < 0) return null;
  return {
    index: i + 1,
    total: ids.length,
    prevId: i > 0 ? ids[i - 1] : null,
    nextId: i < ids.length - 1 ? ids[i + 1] : null,
  };
}
