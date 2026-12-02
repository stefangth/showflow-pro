import { describe, it, expect } from "vitest";
import {
  composeQuickStart,
  pickTargetDate,
  type QuickStartDate,
  type QuickStartInput,
} from "./quickStart";
import { QUICK_START } from "@/lib/orgKind";

const TODAY = "2026-12-02";

function d(over: Partial<QuickStartDate> = {}): QuickStartDate {
  return {
    id: "d1",
    showId: "s1",
    date: "2026-12-10",
    cityId: "c1",
    session1: "19:30",
    status: "open",
    ...over,
  };
}

function input(over: Partial<QuickStartInput> = {}): QuickStartInput {
  return {
    kind: "production",
    activeShowIds: ["s1"],
    dates: [d()],
    showMainSlots: { s1: 2 },
    activeArtistCount: 3,
    tier1StaffedCityIds: ["c1"],
    anyAskSent: true,
    ...over,
  };
}

describe("pickTargetDate", () => {
  it("skips cancelled dates", () => {
    expect(pickTargetDate([d({ status: "cancelled" })], TODAY)).toBeNull();
  });
  it("skips past dates but counts today", () => {
    expect(pickTargetDate([d({ date: "2026-12-01" })], TODAY)).toBeNull();
    expect(pickTargetDate([d({ date: TODAY })], TODAY)?.id).toBe("d1");
  });
  it("requires both a city and a session1 time", () => {
    expect(pickTargetDate([d({ cityId: "c1", session1: null })], TODAY)).toBeNull();
    expect(pickTargetDate([d({ cityId: null, session1: "19:30" })], TODAY)).toBeNull();
    expect(pickTargetDate([d({ cityId: null, session1: null })], TODAY)).toBeNull();
  });
  it("skips an earlier incomplete date in favour of a later complete one", () => {
    const r = pickTargetDate(
      [d({ id: "early", date: "2026-12-03", session1: null }), d({ id: "late", date: "2026-12-09" })],
      TODAY,
    );
    expect(r?.id).toBe("late");
  });
  it("picks the earliest remaining", () => {
    const r = pickTargetDate(
      [d({ id: "b", date: "2026-12-20" }), d({ id: "a", date: "2026-12-05" })],
      TODAY,
    );
    expect(r?.id).toBe("a");
  });
});

describe("QUICK_START", () => {
  it("staffing has no main_cast", () => {
    expect(QUICK_START.staffing).not.toContain("main_cast");
    expect(QUICK_START.production).toContain("main_cast");
  });
});

describe("composeQuickStart", () => {
  it("all done gives null nextStep", () => {
    const m = composeQuickStart(input(), TODAY);
    expect(m.steps.every((s) => s.done)).toBe(true);
    expect(m.nextStep).toBeNull();
    expect(m.firstAskSent).toBe(true);
    expect(m.targetDate?.id).toBe("d1");
  });
  it("staffing steps omit main_cast", () => {
    const m = composeQuickStart(input({ kind: "staffing" }), TODAY);
    expect(m.steps.map((s) => s.key)).toEqual([
      "first_catalog", "first_date", "parts", "people", "send",
    ]);
  });
  it("empty org: first_catalog is next", () => {
    const m = composeQuickStart(
      input({ activeShowIds: [], dates: [], activeArtistCount: 0, anyAskSent: false, tier1StaffedCityIds: [] }),
      TODAY,
    );
    expect(m.steps.every((s) => !s.done)).toBe(true);
    expect(m.nextStep).toBe("first_catalog");
    expect(m.targetDate).toBeNull();
  });
  it("parts uses the target date's show and needs >= 1", () => {
    expect(
      composeQuickStart(input({ showMainSlots: { s1: null } }), TODAY).steps.find((s) => s.key === "parts")?.done,
    ).toBe(false);
    expect(
      composeQuickStart(input({ showMainSlots: { s1: 0 } }), TODAY).steps.find((s) => s.key === "parts")?.done,
    ).toBe(false);
    expect(
      composeQuickStart(input({ showMainSlots: { s2: 4 } }), TODAY).steps.find((s) => s.key === "parts")?.done,
    ).toBe(false);
  });
  it("main_cast needs the target city staffed", () => {
    const m = composeQuickStart(input({ tier1StaffedCityIds: ["c9"] }), TODAY);
    expect(m.steps.find((s) => s.key === "main_cast")?.done).toBe(false);
    expect(m.nextStep).toBe("main_cast");
  });
  it("people needs one active artist; send mirrors anyAskSent", () => {
    const m = composeQuickStart(input({ activeArtistCount: 0, anyAskSent: false }), TODAY);
    expect(m.steps.find((s) => s.key === "people")?.done).toBe(false);
    expect(m.steps.find((s) => s.key === "send")?.done).toBe(false);
    expect(m.firstAskSent).toBe(false);
    expect(m.nextStep).toBe("people");
  });
});
