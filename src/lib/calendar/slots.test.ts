import { describe, it, expect } from 'vitest';
import { openToOfferSlots, unconfirmedSlots } from './slots';

describe('openToOfferSlots', () => {
  it('subtracts everyone covering the date from mainSlots', () => {
    expect(openToOfferSlots({ mainSlots: 6, covering: 4 })).toBe(2);
  });

  it('uses covering (understudies in, lapsed asks out), never the main-only sum', () => {
    // Two main bookings plus a lapsed ask: the main-only sum would say 3.
    const lapsed = { mainSlots: 3, confirmedMain: 2, acceptedMain: 0, pendingMain: 1, covering: 2 };
    expect(openToOfferSlots(lapsed)).toBe(1);
    // An understudy covers the third part: the main-only sum would say 2.
    const understudy = { mainSlots: 3, confirmedMain: 2, acceptedMain: 0, pendingMain: 0, covering: 3 };
    expect(openToOfferSlots(understudy)).toBe(0);
  });

  it('floors at 0 when covering exceeds the slot count', () => {
    expect(openToOfferSlots({ mainSlots: 2, covering: 4 })).toBe(0);
  });

  it('refuses an entry without covering, so the at-risk rule cannot drift', () => {
    // @ts-expect-error covering is required: there is no main-only fallback.
    openToOfferSlots({ mainSlots: 3, confirmedMain: 1, acceptedMain: 1, pendingMain: 1 });
  });
});

describe('unconfirmedSlots', () => {
  it('subtracts only confirmed from mainSlots (offers still count as unconfirmed)', () => {
    expect(unconfirmedSlots({ mainSlots: 6, confirmedMain: 4, acceptedMain: 2, pendingMain: 0 })).toBe(2);
  });

  it('floors at 0 when confirmed meets or exceeds the slot count', () => {
    expect(unconfirmedSlots({ mainSlots: 2, confirmedMain: 3 })).toBe(0);
  });

  it('ignores accepted/pending offers entirely', () => {
    expect(unconfirmedSlots({ mainSlots: 3, confirmedMain: 1, acceptedMain: 2, pendingMain: 0 })).toBe(2);
  });
});

describe('the two metrics are intentionally distinct', () => {
  // A date with an offer in flight is "handled" for casting but still
  // "unconfirmed" for fill progress — the two numbers legitimately differ.
  it('diverges when offers are in flight', () => {
    const entry = { mainSlots: 3, confirmedMain: 1, acceptedMain: 1, pendingMain: 1, covering: 3 };
    expect(openToOfferSlots(entry)).toBe(0);
    expect(unconfirmedSlots(entry)).toBe(2);
  });

  it('agrees when no offers are in flight', () => {
    const entry = { mainSlots: 3, confirmedMain: 1, acceptedMain: 0, pendingMain: 0, covering: 1 };
    expect(openToOfferSlots(entry)).toBe(2);
    expect(unconfirmedSlots(entry)).toBe(2);
  });
});
