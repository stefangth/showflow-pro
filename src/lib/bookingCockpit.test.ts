import { describe, expect, it } from "vitest";
import i18n from "@/i18n";
import { BOOKING_FLOW_DEFAULTS, applyPreset } from "./bookingFlow";
import {
  computeFunnel,
  computeUpNext,
  computeTierAttention,
  tierFillCounts,
  unfilledMainCastDates,
} from "./bookingCockpit";

const TIMES = { windowHours: 48, offerDigestHour: 19, confirmationDigestHour: 20 };
const t = i18n.getFixedT("en", "bookingCopy");

describe("computeFunnel", () => {
  it("counts offered, accepted, and confirmed by group", () => {
    const funnel = computeFunnel([
      { status: "suggested", is_understudy: false },
      { status: "soft_booked", is_understudy: false },
      { status: "confirmed", is_understudy: false },
      { status: "confirmed", is_understudy: true },
      { status: "cancelled", is_understudy: false },
    ]);
    expect(funnel).toEqual({ offered: 4, accepted: 3, confirmedMain: 1, confirmedUnderstudy: 1 });
  });
});

describe("computeUpNext", () => {
  it("classic with pending offers shows digest and expiry pills", () => {
    const items = computeUpNext({ t,
      flow: BOOKING_FLOW_DEFAULTS, times: TIMES, pendingCount: 3,
      nextExpiry: "2026-07-15T19:00:00Z", hasOpenTier: true,
    });
    const texts = items.map((i) => i.text).join("\n");
    expect(texts).toContain("19:00");
    expect(texts).toContain("3 asks expire");
    expect(texts).toContain("Auto-open next round: off");
  });
  it("shows the Berlin-local day when an expiry crosses midnight in UTC", () => {
    // 23:30 UTC on Jul 15 is already 01:30 on Jul 16 in Berlin (CEST, UTC+2),
    // and the booking engine is Berlin-anchored: the pill must say Jul 16.
    const items = computeUpNext({ t,
      flow: BOOKING_FLOW_DEFAULTS, times: TIMES, pendingCount: 1,
      nextExpiry: "2026-07-15T23:30:00Z", hasOpenTier: false,
    });
    const expiry = items.find((i) => i.text.includes("ask expires"));
    expect(expiry?.text).toContain("16/07/2026");
  });
  it("shows the venue day for a London date when Berlin has already moved on", () => {
    const items = computeUpNext({ t,
      flow: BOOKING_FLOW_DEFAULTS, times: TIMES, pendingCount: 1,
      nextExpiry: "2026-07-15T22:30:00Z", hasOpenTier: false, zone: "Europe/London",
    });
    const expiry = items.find((i) => i.text.includes("ask expires"));
    expect(expiry?.text).toContain("15/07/2026");
  });
  it("direct mode shows the single direct-booking pill", () => {
    const items = computeUpNext({ t,
      flow: applyPreset(BOOKING_FLOW_DEFAULTS, "direct"), times: TIMES,
      pendingCount: 0, nextExpiry: null, hasOpenTier: false,
    });
    expect(items).toHaveLength(1);
    expect(items[0].text).toContain("who can be asked");
  });
  it("emits no em- or en-dashes", () => {
    for (const i of computeUpNext({ t, flow: BOOKING_FLOW_DEFAULTS, times: TIMES, pendingCount: 1, nextExpiry: null, hasOpenTier: true })) {
      expect(i.text).not.toMatch(/[—–]/);
    }
  });
});

describe("tierFillCounts", () => {
  it("counts pending and accepted for one tier", () => {
    const counts = tierFillCounts([
      { status: "suggested", offer_tier: 1 },
      { status: "soft_booked", offer_tier: 1 },
      { status: "confirmed", offer_tier: 2 },
      { status: "cancelled", offer_tier: 1 },
    ], 1);
    expect(counts).toEqual({ pending: 1, accepted: 1 });
  });
});

describe("computeTierAttention", () => {
  // One rule with the server (`_shared/tierFill.ts`): per date, everyone
  // covering it (booked, said yes, or asked with the ask still running; any
  // step, by hand too, understudies included) against the main parts.
  const NOW = new Date("2026-07-15T12:00:00Z");
  const LATER = "2026-07-17T12:00:00Z"; // a running ask, not due within 24h
  const base = {
    showDateId: "d1", date: "2026-07-20", program: "TJE", subProgram: "Murder",
    custom: null, slots: { main_cast: 2, understudies: 1 }, tier: 1,
  };
  const yes = (tier: number | null = 1) => ({ status: "soft_booked", offer_tier: tier, offer_expires_at: null });
  const ask = (tier: number | null, due: string | null = LATER) => ({ status: "suggested", offer_tier: tier, offer_expires_at: due });

  it("flags a date whose main parts are not covered, against main parts only", () => {
    const items = computeTierAttention([{ ...base, bookings: [yes()] }], NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ filled: 1, required: 2, atRisk: true, expiresSoon: false, waitingOnAnswers: false });
  });
  it("counts an understudy booking toward the main parts", () => {
    // The input carries no is_understudy: every non-cancelled booking covers.
    expect(computeTierAttention([{ ...base, bookings: [yes(), { status: "confirmed", offer_tier: 1, offer_expires_at: null }] }], NOW))
      .toHaveLength(0);
  });
  it("counts a booking made by hand (no step)", () => {
    expect(computeTierAttention([{ ...base, bookings: [yes(), yes(null)] }], NOW)).toHaveLength(0);
  });
  it("does not count an ask past its deadline", () => {
    const items = computeTierAttention([{ ...base, bookings: [yes(), ask(1, "2026-07-15T11:00:00Z")] }], NOW);
    expect(items[0]).toMatchObject({ filled: 1, atRisk: true });
  });
  it("counts asks from a later step, and marks the date as waiting on answers", () => {
    const items = computeTierAttention([
      { ...base, tier: 1, bookings: [yes(), ask(2), ask(2), ask(2)] },
      { ...base, tier: 2, bookings: [yes(), ask(2), ask(2), ask(2)] },
    ], NOW);
    expect(items).toHaveLength(1); // one item per date, however many steps are open
    expect(items[0]).toMatchObject({
      tier: 1, filled: 4, atRisk: false, expiresSoon: false,
      waitingOnAnswers: true, laterAsks: 3, partsOpenWithoutLaterAsks: 1,
    });
  });
  it("does not mark a date covered by first-step asks as waiting", () => {
    expect(computeTierAttention([{ ...base, bookings: [yes(), ask(1)] }], NOW)).toHaveLength(0);
  });
  it("flags an ask due within 24h in any step when the date needs it, boundary included", () => {
    expect(computeTierAttention([{ ...base, bookings: [yes(), ask(2, "2026-07-16T12:00:00Z")] }], NOW)[0])
      .toMatchObject({ atRisk: false, expiresSoon: true, partsAtStake: 1 });
    expect(computeTierAttention([{ ...base, bookings: [yes(), ask(1, "2026-07-16T12:00:01Z")] }], NOW))
      .toHaveLength(0);
  });
  it("does not flag a covered date whose expiring ask is a spare", () => {
    // 2 main parts, 2 yeses: the ask running out tomorrow is not needed.
    expect(computeTierAttention([{ ...base, bookings: [yes(), yes(), ask(1, "2026-07-16T08:00:00Z")] }], NOW))
      .toHaveLength(0);
  });
  it("keeps two open steps and a lapsed first-step ask as one item", () => {
    const bookings = [yes(), ask(1, "2026-07-15T11:00:00Z"), ask(2)];
    const items = computeTierAttention([{ ...base, tier: 1, bookings }, { ...base, tier: 2, bookings }], NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ filled: 2, atRisk: false, waitingOnAnswers: true, laterAsks: 1 });
  });
  it("drops unconfigured dates and ignores cancelled bookings", () => {
    const items = computeTierAttention([
      { ...base, showDateId: "d2", slots: null, bookings: [] },
      { ...base, showDateId: "d3", bookings: [{ status: "cancelled", offer_tier: 1, offer_expires_at: null }] },
    ], NOW);
    expect(items.map((i) => i.showDateId)).toEqual(["d3"]);
  });
  it("sorts by date ascending", () => {
    const items = computeTierAttention([
      { ...base, showDateId: "later", date: "2026-07-25", bookings: [] },
      { ...base, showDateId: "sooner", date: "2026-07-18", bookings: [] },
    ], NOW);
    expect(items.map((i) => i.showDateId)).toEqual(["sooner", "later"]);
  });
});

describe("unfilledMainCastDates", () => {
  it("returns dates whose confirmed main cast is under the slot count", () => {
    const out = unfilledMainCastDates(
      [
        { id: "d1", date: "2026-07-20", program: "A", subProgram: null, mainSlots: 2 },
        { id: "d2", date: "2026-07-21", program: "B", subProgram: null, mainSlots: 2 },
        { id: "d3", date: "2026-07-22", program: "C", subProgram: null, mainSlots: null },
      ],
      new Map([["d1", 2], ["d2", 1]]),
    );
    expect(out).toEqual([
      { id: "d2", date: "2026-07-21", program: "B", subProgram: null, mainBooked: 1, mainSlots: 2 },
    ]);
  });
});
