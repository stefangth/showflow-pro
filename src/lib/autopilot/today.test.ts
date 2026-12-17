import { describe, expect, it } from "vitest";
import { BOOKING_FLOW_DEFAULTS } from "@/lib/bookingFlow";
import type { TierAttentionInput } from "@/lib/bookingCockpit";
import {
  fillingOnTheirOwnCount,
  needsHumanDateIds,
  canUndoFeedRow,
  computeToday as computeTodayIn,
  feedAffordance as feedAffordanceIn,
  type AtRiskDateFacts,
  type BouncedAsk,
  type CancelledUntoldInput,
  type FeedInput,
  type TodayInput,
} from "./today";

const TIMES = { windowHours: 48, offerDigestHour: 19, confirmationDigestHour: 20 };
const DIGEST_FLOW = { offer_delivery: "digest" as const };
const IMMEDIATE_FLOW = { offer_delivery: "immediate" as const };

// Most cases below are written against a Berlin workspace, which must behave exactly as
// before the workspace zone existed; the zone cases further down call the real functions
// with London and New York.
const BERLIN = "Europe/Berlin";
const feedAffordance = (...args: Parameters<typeof feedAffordanceIn> extends [...infer A, string] ? A : never) =>
  feedAffordanceIn(...args, BERLIN);
const computeToday = (input: TodayInput, now: Date) => computeTodayIn(input, now, BERLIN);

describe("feedAffordance", () => {
  it("returns review when emailedAt is non-null, regardless of clock", () => {
    // now is deep in the small hours, well before the digest hour — would be
    // "undo" on the clock alone, but the email already went out.
    const now = new Date("2026-07-15T02:00:00Z");
    const affordance = feedAffordance(
      { emailedAt: "2026-07-15T01:00:00Z", actedAt: "2026-07-14T20:00:00Z" },
      DIGEST_FLOW,
      TIMES,
      now,
    );
    expect(affordance).toBe("review");
  });

  it("returns undo for a digest org before the digest hour on the action's Berlin day", () => {
    // Acted at 08:00 Berlin (06:00Z, CEST); now is 10:00 Berlin the same day — before 19:00.
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-07-15T06:00:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-07-15T08:00:00Z"),
    );
    expect(affordance).toBe("undo");
  });

  it("returns review for a digest org once past the digest hour on the action's Berlin day", () => {
    // Acted at 08:00 Berlin (06:00Z); now is 20:00 Berlin the same day — past 19:00.
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-07-15T06:00:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-07-15T18:00:00Z"),
    );
    expect(affordance).toBe("review");
  });

  it("returns review immediately for an immediate-delivery org", () => {
    // The mail is already gone the instant the action happened — no undo window at all.
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-07-15T06:00:00Z" },
      IMMEDIATE_FLOW,
      TIMES,
      new Date("2026-07-15T06:00:01Z"),
    );
    expect(affordance).toBe("review");
  });

  it("evaluates the digest boundary in Europe/Berlin, matching the brief's own example", () => {
    // 20:00 UTC on the 17th is already 22:00 in Berlin (CEST, UTC+2) — after that
    // day's 19:00 digest has already run. The action therefore rides TOMORROW's
    // (the 18th's) digest instead, so it stays undoable at 22:15 Berlin the same
    // (17th) evening — this used to wrongly read "review" by checking the clock
    // against the digest that had already left without it.
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-08-17T20:00:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-08-17T20:15:00Z"),
    );
    expect(affordance).toBe("undo");
  });

  it("evaluates the digest boundary in Berlin, not in raw UTC hours", () => {
    // Acted at 17:30 UTC = 19:30 Berlin — already past that day's 19:00 digest,
    // so the action rides the NEXT (tomorrow's) digest instead and is still
    // undoable. "now" is 18:00 UTC = 20:00 Berlin, the SAME Berlin calendar day
    // as actedAt, still well before tomorrow's digest — must stay "undo". (This
    // is also the corrected case for finding 1: the code used to check `now`
    // against the digest hour on actedAt's OWN day, so an action taken at 19:30
    // — after that digest had already gone — read as reviewable a mere 30
    // minutes later, 23 hours before the digest that actually carries it.) A
    // UTC-hour-only implementation would see 18 < 19 and also answer "undo",
    // but for the wrong reason — it would just as wrongly say "undo" for a
    // `now` of, say, 2026-08-18T17:00:00Z (19:00 Berlin the NEXT day, i.e. the
    // exact moment the carrying digest fires), which the Berlin-anchored
    // boundary correctly flips to "review".
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-08-17T17:30:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-08-17T18:00:00Z"),
    );
    expect(affordance).toBe("undo");
  });

  it("reads the digest hour in the workspace zone, not Berlin", () => {
    // 18:30 UTC in August: 19:30 in Berlin (past a 19:00 digest), 19:30 in London too
    // (BST), but 14:30 in New York. Acted 12:00 UTC that day.
    const row = { emailedAt: null, actedAt: "2026-08-17T12:00:00Z" };
    const now = new Date("2026-08-17T18:30:00Z");
    expect(feedAffordanceIn(row, DIGEST_FLOW, TIMES, now, "Europe/Berlin")).toBe("review");
    expect(feedAffordanceIn(row, DIGEST_FLOW, TIMES, now, "America/New_York")).toBe("undo");
    // 17:30 UTC: 19:30 Berlin (sent) but 18:30 London (not yet).
    const early = new Date("2026-08-17T17:30:00Z");
    expect(feedAffordanceIn(row, DIGEST_FLOW, TIMES, early, "Europe/Berlin")).toBe("review");
    expect(feedAffordanceIn(row, DIGEST_FLOW, TIMES, early, "Europe/London")).toBe("undo");
  });

  it("rolls undo over to the NEXT digest when the action landed at/after today's digest hour (finding 1)", () => {
    // Acted 19:30 Berlin Monday (2026-08-17) — at/after that day's 19:00 digest,
    // so it rides Tuesday's digest instead of Monday's. Still undoable the next
    // evening, right up to but not including Tuesday's own 19:00 digest.
    const actedAt = "2026-08-17T17:30:00Z"; // 19:30 Berlin, Mon 17 Aug
    expect(
      feedAffordance({ emailedAt: null, actedAt }, DIGEST_FLOW, TIMES, new Date("2026-08-18T16:00:00Z")), // 18:00 Berlin Tue
    ).toBe("undo");
    expect(
      feedAffordance({ emailedAt: null, actedAt }, DIGEST_FLOW, TIMES, new Date("2026-08-18T17:30:00Z")), // 19:30 Berlin Tue
    ).toBe("review");
  });

  // The three cases below all exercise the DAY-KEY comparison branches
  // (`nowDay > actedDay` / `nowDay < actedDay`), which every case above leaves untouched
  // by keeping actedAt and now on the same Berlin calendar day. None of the branches
  // above can regress to a naive UTC-day (or local-day) comparison without being caught,
  // because a Berlin calendar day and its UTC calendar day only ever disagree in the
  // narrow band either side of midnight Berlin time (23:00-24:00 UTC in CEST, the summer
  // dates used here) — exactly the band these three cases sit in.

  it("keeps undo across a Berlin day rollover its UTC calendar day has not shown yet", () => {
    // actedAt: 2026-08-17T23:30:00Z is CEST (UTC+2) 2026-08-18 01:30 -- already Berlin day
    // 18, but still UTC day 17. now: 2026-08-18T08:00:00Z is Berlin 10:00 on the 18th (UTC
    // day 18 too) -- the SAME Berlin day as actedAt, well before the 19:00 digest, so this
    // must be "undo". A UTC-day comparison would see actedDay=17 and nowDay=18, read that
    // as a later day, and wrongly answer "review".
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-08-17T23:30:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-08-18T08:00:00Z"),
    );
    expect(affordance).toBe("undo");
  });

  it("flips to review once now crosses into the next Berlin day, even while its own UTC day still reads as the acted day", () => {
    // actedAt: 2026-08-18T10:00:00Z is Berlin 12:00 on the 18th -- Berlin day 18, UTC day
    // 18. now: 2026-08-18T23:15:00Z is CEST 2026-08-19 01:15 -- already Berlin day 19, but
    // still UTC day 18, the same UTC day as actedAt. The real (Berlin) comparison must see
    // this as a later day and answer "review", even though the digest boundary itself
    // (19:00) has nothing to do with it here -- the day alone already settles it.
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-08-18T10:00:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-08-18T23:15:00Z"),
    );
    expect(affordance).toBe("review");
  });

  it("is the symmetric case under CET (winter): a UTC-day comparison would wrongly fall through to undo", () => {
    // Same mechanism as the CEST case above -- now has rolled into the next Berlin day
    // while its UTC day still matches actedAt's -- checked under the OTHER Berlin UTC
    // offset (CET, UTC+1, winter) so the day-key fix is not incidentally only correct
    // during summer time. actedAt: 2026-01-18T10:00:00Z is Berlin 11:00 on the 18th
    // (Berlin day 18, UTC day 18). now: 2026-01-18T23:15:00Z is CET 2026-01-19 00:15 --
    // already Berlin day 19, but still UTC day 18, matching actedAt's UTC day. Correctly
    // this is a later Berlin day, so "review". A UTC-day comparison sees the same UTC day
    // for both, falls through to the minutes-since-midnight check, and reads now's Berlin
    // clock time (00:15, just after midnight) as long before the 19:00 digest -- wrongly
    // answering "undo".
    const affordance = feedAffordance(
      { emailedAt: null, actedAt: "2026-01-18T10:00:00Z" },
      DIGEST_FLOW,
      TIMES,
      new Date("2026-01-18T23:15:00Z"),
    );
    expect(affordance).toBe("review");
  });
});

const NOW = new Date("2026-07-15T12:00:00Z"); // Berlin day key 2026-07-15

const attentionBase: TierAttentionInput = {
  showDateId: "d1",
  date: "2026-07-20",
  program: "Hamlet",
  subProgram: "Abend",
  custom: null,
  slots: { main_cast: 2, understudies: 1 },
  tier: 1,
  bookings: [{ status: "soft_booked", offer_tier: 1, offer_expires_at: null }], // filled=1, required=2 main parts -> at risk
};

const factsBase: AtRiskDateFacts = {
  showDateId: "d1",
  where: "Thalia Theater, Hamburg",
  hasUnopenedTier: false,
  unaskedEligibleCount: 0,
  nextCastName: "Ensemble Nord",
  nextCastFreeCount: 6,
  rosterCount: 14,
  rosterFreeCount: 9,
  nextTierNumber: null,
};

const cancelledBase: CancelledUntoldInput = {
  showDateId: "c1",
  date: "2026-07-18",
  program: "Die Zauberflöte",
  subProgram: null,
  venue: "Opera House, Berlin",
  cancellationReason: "venue_unavailable",
  castNotifiedAt: null,
  artistNames: ["Anna K.", "Ben O."],
};

function buildInput(overrides: Partial<TodayInput>): TodayInput {
  return {
    tierAttention: [],
    atRiskFacts: [],
    cancelledUntold: [],
    bounced: [],
    feed: [],
    flow: BOOKING_FLOW_DEFAULTS,
    times: TIMES,
    lapsedOffers: [],
    fillingOnTheirOwn: 0,
    bookedOvernight: 0,
    ...overrides,
  };
}

describe("computeToday: exhausted", () => {
  it("is true only when there is no unopened tier AND no unasked eligible artist", () => {
    const model = computeToday(
      buildInput({
        tierAttention: [attentionBase],
        atRiskFacts: [{ ...factsBase, hasUnopenedTier: false, unaskedEligibleCount: 0 }],
      }),
      NOW,
    );
    expect(model.items).toHaveLength(1);
    expect(model.items[0]).toMatchObject({ kind: "at_risk", exhausted: true });
  });

  it("is false when a further tier could still be opened", () => {
    const model = computeToday(
      buildInput({
        tierAttention: [attentionBase],
        atRiskFacts: [{ ...factsBase, hasUnopenedTier: true, unaskedEligibleCount: 0 }],
      }),
      NOW,
    );
    expect(model.items[0]).toMatchObject({ exhausted: false });
  });

  it("is false when an eligible artist has not yet been asked", () => {
    const model = computeToday(
      buildInput({
        tierAttention: [attentionBase],
        atRiskFacts: [{ ...factsBase, hasUnopenedTier: false, unaskedEligibleCount: 3 }],
      }),
      NOW,
    );
    expect(model.items[0]).toMatchObject({ exhausted: false });
  });
});

describe("computeToday: at-risk date mapping", () => {
  it("counts daysOut from the workspace day, so New York is a day behind Berlin after midnight UTC", () => {
    // 2026-07-16T02:00Z is the 16th in Berlin but still the 15th in New York.
    const at = new Date("2026-07-16T02:00:00Z");
    const input = buildInput({ tierAttention: [attentionBase], atRiskFacts: [factsBase] });
    expect(computeTodayIn(input, at, "Europe/Berlin").items[0]).toMatchObject({ daysOut: 4 });
    expect(computeTodayIn(input, at, "America/New_York").items[0]).toMatchObject({ daysOut: 5 });
  });

  it("carries the resolution-option figures and computed places/daysOut", () => {
    const model = computeToday(
      buildInput({ tierAttention: [attentionBase], atRiskFacts: [factsBase] }),
      NOW,
    );
    expect(model.items[0]).toMatchObject({
      kind: "at_risk",
      showDateId: "d1",
      date: "2026-07-20",
      title: "Hamlet, Abend",
      where: "Thalia Theater, Hamburg",
      placesEmpty: 1, // 2 main parts - 1 covering
      daysOut: 5, // 2026-07-20 minus 2026-07-15
      nextCastName: "Ensemble Nord",
      nextCastFreeCount: 6,
      rosterCount: 14,
      rosterFreeCount: 9,
    });
  });

  it("drops an at-risk date with no matching facts row rather than guessing", () => {
    const model = computeToday(
      buildInput({ tierAttention: [attentionBase], atRiskFacts: [] }),
      NOW,
    );
    expect(model.items).toHaveLength(0);
  });
});

describe("computeToday: cancelled, cast not told", () => {
  it("excludes a cancelled date whose cast_notified_at is set", () => {
    const model = computeToday(
      buildInput({ cancelledUntold: [{ ...cancelledBase, castNotifiedAt: "2026-07-10T09:00:00Z" }] }),
      NOW,
    );
    expect(model.items).toHaveLength(0);
  });

  it("excludes a cancelled date with no confirmed or soft-booked artists (nobody to tell)", () => {
    const model = computeToday(
      buildInput({ cancelledUntold: [{ ...cancelledBase, artistNames: [] }] }),
      NOW,
    );
    expect(model.items).toHaveLength(0);
  });

  it("includes a cancelled date with someone still holding it and not yet told", () => {
    const model = computeToday(buildInput({ cancelledUntold: [cancelledBase] }), NOW);
    expect(model.items).toHaveLength(1);
    expect(model.items[0]).toMatchObject({
      kind: "cancelled_untold",
      showDateId: "c1",
      date: "2026-07-18",
      title: "Die Zauberflöte",
      where: "Opera House, Berlin",
      daysOut: 3,
      artistNames: ["Anna K.", "Ben O."],
    });
  });
});

describe("computeToday: openCount", () => {
  it("counts the bounced banner once, not once per bounced ask", () => {
    const bounced: BouncedAsk[] = [
      { artistId: "a1", artistName: "Anna K.", email: "anna@example.com", showDateId: "d1", dateLabel: "Hamlet on 20 Jul", bouncedAt: "2026-07-14T09:00:00Z" },
      { artistId: "a2", artistName: "Ben O.", email: "ben@example.com", showDateId: "d1", dateLabel: "Hamlet on 20 Jul", bouncedAt: "2026-07-14T09:05:00Z" },
      { artistId: "a3", artistName: "Cara M.", email: "cara@example.com", showDateId: "d1", dateLabel: "Hamlet on 20 Jul", bouncedAt: "2026-07-14T09:10:00Z" },
    ];
    const model = computeToday(
      buildInput({
        tierAttention: [attentionBase],
        atRiskFacts: [factsBase],
        bounced,
      }),
      NOW,
    );
    expect(model.items).toHaveLength(1);
    expect(model.bounced).toHaveLength(3);
    expect(model.openCount).toBe(2); // 1 item + 1 banner, not 1 + 3
  });

  it("adds nothing for the banner when there are no bounced asks", () => {
    const model = computeToday(
      buildInput({ tierAttention: [attentionBase], atRiskFacts: [factsBase], bounced: [] }),
      NOW,
    );
    expect(model.openCount).toBe(1);
  });
});

describe("computeToday: sorting", () => {
  it("sorts items by date ascending, mixing kinds", () => {
    const laterAtRisk: TierAttentionInput = { ...attentionBase, showDateId: "d2", date: "2026-07-25" };
    const laterFacts: AtRiskDateFacts = { ...factsBase, showDateId: "d2" };
    const earlierCancelled: CancelledUntoldInput = { ...cancelledBase, showDateId: "c1", date: "2026-07-16" };

    const model = computeToday(
      buildInput({
        tierAttention: [laterAtRisk],
        atRiskFacts: [laterFacts],
        cancelledUntold: [earlierCancelled],
      }),
      NOW,
    );
    expect(model.items.map((i) => i.date)).toEqual(["2026-07-16", "2026-07-25"]);
    expect(model.items.map((i) => i.kind)).toEqual(["cancelled_untold", "at_risk"]);
  });
});

describe("computeToday: feed and pass-through counts", () => {
  it("maps feed rows through feedAffordance and passes fillingOnTheirOwn/bookedOvernight through", () => {
    const feed: FeedInput[] = [
      {
        id: "f1", kind: "ask", count: 1, names: "", show: "Hamlet, Abend", date: "20 Jul",
        at: "07:02", actedAt: "2026-07-15T06:00:00Z", emailedAt: "2026-07-15T06:01:00Z", bookingIds: [],
        allConfirmed: false, waitingCount: 0, latestAt: "2026-07-15T06:00:00Z",
      },
      {
        id: "f2", kind: "book", count: 1, names: "Ben O.", show: "Faust", date: "21 Jul",
        at: "07:05", actedAt: "2026-07-15T06:00:00Z", emailedAt: null, bookingIds: ["b1"],
        allConfirmed: true, waitingCount: 0, latestAt: "2026-07-15T06:00:00Z",
      },
    ];
    const model = computeToday(
      buildInput({ feed, fillingOnTheirOwn: 4, bookedOvernight: 2 }),
      new Date("2026-07-15T08:00:00Z"), // 10:00 Berlin — before the 19:00 digest
    );
    expect(model.feed).toEqual([
      // already emailed
      {
        id: "f1", kind: "ask", count: 1, names: "", show: "Hamlet, Abend", date: "20 Jul",
        at: "07:02", affordance: "review", bookingIds: [], allConfirmed: false,
      },
      // not yet emailed, before digest
      {
        id: "f2", kind: "book", count: 1, names: "Ben O.", show: "Faust", date: "21 Jul",
        at: "07:05", affordance: "undo", bookingIds: ["b1"], allConfirmed: true,
      },
    ]);
    expect(model.fillingOnTheirOwn).toBe(4);
    expect(model.bookedOvernight).toBe(2);
  });
});

// The board's own copy branches on this, so it has to come off the org's real flow
// rather than being assumed: with the last word kept, an overnight yes is a hold,
// not a booking.
describe("computeToday: producerConfirmation", () => {
  it("carries the org's producer_confirmation onto the model", () => {
    expect(computeToday(buildInput({ flow: { ...BOOKING_FLOW_DEFAULTS, producer_confirmation: true } }), NOW)
      .producerConfirmation).toBe(true);
    expect(computeToday(buildInput({ flow: { ...BOOKING_FLOW_DEFAULTS, producer_confirmation: false } }), NOW)
      .producerConfirmation).toBe(false);
  });
});

describe("canUndoFeedRow", () => {
  it("ties each row's reversal to the right the mutation actually needs", () => {
    const all = { canBook: true, canAsk: true };
    expect(canUndoFeedRow("book", all)).toBe(true);
    expect(canUndoFeedRow("ask", all)).toBe(true);
    // Neither has a reversal mutation at all.
    expect(canUndoFeedRow("draft", all)).toBe(false);
    expect(canUndoFeedRow("notify", all)).toBe(false);

    expect(canUndoFeedRow("book", { canBook: false, canAsk: true })).toBe(false);
    expect(canUndoFeedRow("ask", { canBook: true, canAsk: false })).toBe(false);
  });
});

// An offer that lapsed unanswered since the feed's lookback is the reason a date
// turned at risk, so the card has to say so instead of leaving the producer to guess.
describe("computeToday: lapsed offers", () => {
  it("maps lapsed offers onto the at-risk date", () => {
    const model = computeToday(
      buildInput({
        tierAttention: [attentionBase],
        atRiskFacts: [factsBase],
        lapsedOffers: [{ showDateId: attentionBase.showDateId, names: ["Anna K.", "Ben O."], at: "17:00" }],
      }),
      NOW,
    );
    expect(model.items[0]).toMatchObject({
      kind: "at_risk",
      lapsedOffers: { names: ["Anna K.", "Ben O."], at: "17:00" },
    });
  });

  it("is null for an at-risk date with no lapsed offer", () => {
    const model = computeToday(
      buildInput({
        tierAttention: [attentionBase],
        atRiskFacts: [factsBase],
        lapsedOffers: [{ showDateId: "some-other-date", names: ["Anna K."], at: "17:00" }],
      }),
      NOW,
    );
    expect(model.items[0]).toMatchObject({ kind: "at_risk", lapsedOffers: null });
  });
});

// A row that arrives while the board is open must land where it is seen: the
// at-risk cards already sit above the feed, so a new row at the bottom of it
// is below the fold and its arrival highlight finishes unseen.
describe("computeToday: feed order", () => {
  function row(id: string, kind: FeedInput["kind"], actedAt: string, latestAt: string): FeedInput {
    return {
      id, kind, count: 1, names: "", show: "Hamlet", date: "20 Jul", at: "07:00",
      actedAt, latestAt, emailedAt: null, bookingIds: [], allConfirmed: false, waitingCount: 0,
    };
  }

  it("orders the feed newest first, by each row's latest member", () => {
    const model = computeToday(
      buildInput({
        feed: [
          // grouped ask: earliest 06:00, but its latest member is 09:00
          row("ask:d1:1", "ask", "2026-07-15T06:00:00Z", "2026-07-15T09:00:00Z"),
          row("ask:d2:1", "ask", "2026-07-15T07:00:00Z", "2026-07-15T07:00:00Z"),
          row("draft:d3", "draft", "2026-07-15T08:00:00Z", "2026-07-15T08:00:00Z"),
          // the newest thing that happened is a book row, pushed last by the data layer
          row("book:d4", "book", "2026-07-15T09:30:00Z", "2026-07-15T09:30:00Z"),
          row("notify:d5", "notify", "2026-07-15T05:00:00Z", "2026-07-15T05:00:00Z"),
        ],
      }),
      NOW,
    );
    expect(model.feed.map((r) => r.id)).toEqual(["book:d4", "ask:d1:1", "draft:d3", "ask:d2:1", "notify:d5"]);
  });

  it("keeps the incoming order for rows with the same latest time", () => {
    const model = computeToday(
      buildInput({
        feed: [
          row("a", "ask", "2026-07-15T06:00:00Z", "2026-07-15T06:00:00Z"),
          row("b", "book", "2026-07-15T06:00:00Z", "2026-07-15T06:00:00Z"),
        ],
      }),
      NOW,
    );
    expect(model.feed.map((r) => r.id)).toEqual(["a", "b"]);
  });

  // The undo window reasons about the EARLIEST member (`actedAt`), so sorting by
  // the latest one must not move it.
  it("still reads the undo window off the earliest member", () => {
    const model = computeToday(
      buildInput({
        feed: [row("ask:d1:1", "ask", "2026-07-14T20:00:00Z", "2026-07-15T06:00:00Z")],
      }),
      new Date("2026-07-15T08:00:00Z"),
    );
    // acted 22:00 Berlin, after the 19:00 digest: undo until the next one
    expect(model.feed[0].affordance).toBe("undo");
  });
});

describe("computeToday: waiting on answers", () => {
  // Elisa's demo date after "Open it up to Cast 2": one yes from step 1, three
  // running step 2 asks, two main parts. Covered, but only by the later asks.
  const LATER = "2026-07-17T12:00:00Z";
  const waitingRow: TierAttentionInput = {
    ...attentionBase,
    bookings: [
      { status: "soft_booked", offer_tier: 1, offer_expires_at: null },
      { status: "suggested", offer_tier: 2, offer_expires_at: LATER },
      { status: "suggested", offer_tier: 2, offer_expires_at: LATER },
      { status: "suggested", offer_tier: 2, offer_expires_at: LATER },
    ],
  };

  it("puts the date in waiting, not in the things that need a human", () => {
    const model = computeToday(buildInput({ tierAttention: [waitingRow], atRiskFacts: [factsBase] }), NOW);
    expect(model.items).toHaveLength(0);
    expect(model.openCount).toBe(0);
    expect(model.waiting).toEqual([{
      kind: "waiting", showDateId: "d1", date: "2026-07-20", title: "Hamlet, Abend",
      where: "Thalia Theater, Hamburg", daysOut: 5, asksOut: 3, partsOpen: 1,
    }]);
  });

  it("keeps a waiting date with a needed ask due within 24h as a thing that needs a human", () => {
    const soon = {
      ...waitingRow,
      bookings: [waitingRow.bookings[0], { status: "suggested", offer_tier: 2, offer_expires_at: "2026-07-16T08:00:00Z" }],
    };
    const model = computeToday(buildInput({ tierAttention: [soon], atRiskFacts: [factsBase] }), NOW);
    expect(model.items.map((i) => i.kind)).toEqual(["at_risk"]);
    // Covered for now, but 1 part rides on the ask that runs out: never "0 parts empty".
    expect(model.items[0]).toMatchObject({ placesEmpty: 1 });
    expect(model.waiting).toEqual([]);
  });
});

describe("needsHumanDateIds and fillingOnTheirOwnCount", () => {
  const LATER = "2026-07-17T12:00:00Z";
  const short = attentionBase; // 1 of 2 main parts covered
  const waiting: TierAttentionInput = {
    ...attentionBase, showDateId: "w",
    bookings: [
      { status: "soft_booked", offer_tier: 1, offer_expires_at: null },
      { status: "suggested", offer_tier: 2, offer_expires_at: LATER },
    ],
  };
  const fine: TierAttentionInput = {
    ...attentionBase, showDateId: "f",
    bookings: [
      { status: "soft_booked", offer_tier: 1, offer_expires_at: null },
      { status: "suggested", offer_tier: 1, offer_expires_at: LATER },
    ],
  };
  const rows = [short, { ...short, tier: 2 }, waiting, fine];

  it("lists only dates a human has to act on", () => {
    expect(needsHumanDateIds(rows, NOW)).toEqual(["d1"]);
  });
  it("counts waiting dates as filling on their own, each date once", () => {
    expect(fillingOnTheirOwnCount(rows, NOW)).toBe(2);
  });
});
