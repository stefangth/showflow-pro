import { describe, it, expect } from "vitest";
import { composeGetRunningV3, visibleSteps, type GetRunningInputV3 } from "./steps";
import { computeBookingSetupStatus } from "@/lib/bookings/setupStatus";
import { computeSetupStatus } from "@/lib/hireOrders/setupStatus";
import { HIRE_ORDER_DEFAULT_TERMS } from "@/config/app.config";

/**
 * The board-wide twin of the quick start's "empty org" rule: in an org nobody has worked
 * in yet, no step on the 17-step board may read as done.
 *
 * The input is built through the REAL upstream composers (booking + hire-order setup
 * status) from what a freshly provisioned org actually holds, not from hand-set step
 * flags, so a vacuous truth anywhere in the chain fails here. What provisioning writes
 * (provision_org + provision-org):
 *  - the starter catalog: skills, cities and casts, but no shows, dates or artists;
 *  - the "off" booking flow row (inactive), its template id, and its three timing keys;
 *  - org_kind + org_kind_set_at, when the super-admin picked a workspace type.
 */
function emptyOrgInput(overrides: Partial<GetRunningInputV3> = {}): GetRunningInputV3 {
  const booking = computeBookingSetupStatus({
    flowChosen: false, // the off flow row exists but is not active
    hasAnyShows: false,
    shows: [],
    timingChosen: true, // provisioning writes all three timing keys with the off template
    coverage: { futurePairs: [], showPriorities: [], cityPriorities: [], nonEmptyCastIds: [] },
    artistCount: 0,
    dateCount: 0,
    artistAcceptance: false,
  });
  const hire = computeSetupStatus({
    letterhead: null,
    terms: HIRE_ORDER_DEFAULT_TERMS, // the clause-less fallback an org inherits
    countersignChosen: false,
  });
  return {
    role: "admin",
    bookingOn: true,
    hireOrdersOn: true,
    booking,
    hire,
    datesSource: null,
    datesConnectDone: false,
    datesMapDone: false,
    datesCitiesDone: booking.datesWithoutCity === 0,
    datesCitiesUnknown: false,
    hasAnyDates: booking.hasAnyDates,
    orgKindChosen: false,
    producerCount: 0,
    skillGaps: 0, // no show requires a skill, so nothing is uncovered
    feeDone: false,
    documentDone: false,
    canManageShows: true,
    canEditScheduling: true,
    canEditBooking: true,
    canManageSkills: true,
    canEditHire: true,
    canAddArtists: true,
    canInvite: true,
    ...overrides,
  };
}

describe("composeGetRunningV3 on an empty org", () => {
  it("shows no step as done, across all 17", () => {
    const m = composeGetRunningV3(emptyOrgInput());
    const steps = m.phases.flatMap((p) => p.steps);
    expect(steps).toHaveLength(17);
    expect(steps.filter((s) => s.done).map((s) => s.key)).toEqual([]);
    expect(m.doneCount).toBe(0);
    expect(m.complete).toBe(false);
    expect(m.canFirstOffer).toBe(false);
    expect(m.nextStep).toEqual({ phase: "get_dates", key: "workspace" });
  });

  it("holds for every dates source, including the ones that hide steps", () => {
    for (const datesSource of ["airtable", "sheet", "manual"] as const) {
      const m = composeGetRunningV3(emptyOrgInput({
        datesSource,
        // A manual source reports connect/map trivially done; those steps are hidden then.
        datesConnectDone: datesSource === "manual",
        datesMapDone: datesSource === "manual",
      }));
      const done = visibleSteps(m.phases.flatMap((p) => p.steps)).filter((s) => s.done).map((s) => s.key);
      // Picking the source is the one decision made here, so it is the one step done.
      expect(done).toEqual(["source"]);
    }
  });

  it("holds for a producer viewer and with either module off", () => {
    for (const overrides of [{ role: "producer" as const }, { hireOrdersOn: false, hire: null }, { bookingOn: false, booking: null }]) {
      const m = composeGetRunningV3(emptyOrgInput(overrides));
      expect(m.doneCount).toBe(0);
    }
  });

  it("only counts the workspace type when someone actually chose it at provisioning", () => {
    const m = composeGetRunningV3(emptyOrgInput({ orgKindChosen: true }));
    const done = m.phases.flatMap((p) => p.steps).filter((s) => s.done).map((s) => s.key);
    expect(done).toEqual(["workspace"]);
  });
});
