import { describe, it, expect } from "vitest";
import { formatDateDMY } from "@/lib/dates";
import {
  ONBOARDING_STEPS,
  currentDotTone,
  daysText,
  stepDateText,
  stepHint,
  funnelByKind,
  orgProgress,
  sortProgress,
  stepLabel,
  type MilestoneRow,
  type StepKey,
} from "./onboardingFunnel";

const NOW = new Date("2026-12-02T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function row(over: Partial<MilestoneRow> & { reached?: Partial<Record<StepKey, string>> } = {}): MilestoneRow {
  const { reached = {}, ...rest } = over;
  const at = Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, null])) as Record<StepKey, string | null>;
  at.org_created = daysAgo(30);
  Object.assign(at, reached);
  return {
    org_id: "o1",
    name: "Org",
    org_kind: "production",
    booking_flow_enabled: true,
    contracts_enabled: true,
    sample_opened_at: null,
    at,
    ...rest,
  };
}

const allReached = (d = 1): Partial<Record<StepKey, string>> =>
  Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, daysAgo(d)]));

describe("stepLabel", () => {
  it("uses the kind's words for catalog, date and contract", () => {
    expect(stepLabel("first_catalog", "production")).toBe("First production");
    expect(stepLabel("first_catalog", "staffing")).toBe("First client");
    expect(stepLabel("first_date", "production")).toBe("First date");
    expect(stepLabel("first_date", "staffing")).toBe("First shift");
    expect(stepLabel("first_contract", "production")).toBe("First contract");
    expect(stepLabel("first_contract", "staffing")).toBe("First work order");
  });

  it("uses fixed labels for the other six steps", () => {
    expect(["org_created", "admin_in", "first_people", "first_login", "first_ask", "first_yes"]
      .map((k) => stepLabel(k as StepKey, "staffing"))).toEqual([
      "Org created", "Admin signed in", "First people added", "Someone has a login", "First ask sent", "First yes",
    ]);
  });

  it("lists nine steps in spec order", () => {
    expect(ONBOARDING_STEPS.map((s) => s.key)).toEqual([
      "org_created", "admin_in", "first_catalog", "first_date", "first_people",
      "first_login", "first_ask", "first_yes", "first_contract",
    ]);
  });
});

describe("orgProgress", () => {
  it("an org with only its creation is stuck at admin_in since creation", () => {
    const p = orgProgress(row({ reached: { org_created: daysAgo(5) } }), NOW);
    expect(p.current).toBe("admin_in");
    expect(p.daysStuck).toBe(5);
    expect(p.tone).toBe("waiting");
    expect(p.finished).toBe(false);
    expect(p.steps.map((s) => s.state)).toEqual(["done", "current", "todo", "todo", "todo", "todo", "todo", "todo", "todo"]);
  });

  it.each([
    [2, "neutral"],
    [3, "waiting"],
    [13, "waiting"],
    [14, "risk"],
  ])("%i days stuck is tone %s", (days, tone) => {
    expect(orgProgress(row({ reached: { org_created: daysAgo(days) } }), NOW).tone).toBe(tone);
  });

  it("steps reached out of order: current is the lowest gap, days count from the latest done step", () => {
    const p = orgProgress(row({ reached: {
      org_created: daysAgo(20), admin_in: daysAgo(19), first_catalog: daysAgo(18), first_people: daysAgo(2),
    } }), NOW);
    expect(p.current).toBe("first_date");
    expect(p.daysStuck).toBe(2);
    expect(p.steps.find((s) => s.key === "first_people")?.state).toBe("done");
    expect(p.steps.find((s) => s.key === "first_date")?.state).toBe("current");
  });

  it("with both modules off, reaching steps 1 to 6 finishes the org", () => {
    const reached = allReached();
    delete reached.first_ask; delete reached.first_yes; delete reached.first_contract;
    const p = orgProgress(row({ booking_flow_enabled: false, contracts_enabled: false, reached }), NOW);
    expect(p.finished).toBe(true);
    expect(p.current).toBeNull();
    expect(p.daysStuck).toBeNull();
    expect(p.tone).toBe("confirmed");
    expect(p.steps.slice(6).map((s) => s.state)).toEqual(["off", "off", "off"]);
  });

  it("with contracts off, reaching steps 1 to 8 finishes the org", () => {
    const reached = allReached();
    delete reached.first_contract;
    const p = orgProgress(row({ contracts_enabled: false, reached }), NOW);
    expect(p.finished).toBe(true);
    expect(p.steps[8].state).toBe("off");
  });

  it("an off step is never current even when earlier steps are missing", () => {
    const p = orgProgress(row({ booking_flow_enabled: false, reached: { org_created: daysAgo(1) } }), NOW);
    expect(p.steps[6].state).toBe("off");
    expect(p.current).toBe("admin_in");
  });

  it("all nine reached is finished", () => {
    expect(orgProgress(row({ reached: allReached() }), NOW).finished).toBe(true);
  });
});

describe("sortProgress", () => {
  it("puts stuck orgs first by days desc then name, finished last", () => {
    const list = [
      orgProgress(row({ org_id: "done", name: "A done", reached: allReached() }), NOW),
      orgProgress(row({ org_id: "b", name: "B", reached: { org_created: daysAgo(5) } }), NOW),
      orgProgress(row({ org_id: "a", name: "A", reached: { org_created: daysAgo(5) } }), NOW),
      orgProgress(row({ org_id: "old", name: "Z", reached: { org_created: daysAgo(40) } }), NOW),
    ];
    expect(sortProgress(list).map((p) => p.row.org_id)).toEqual(["old", "a", "b", "done"]);
  });
});

describe("funnelByKind", () => {
  it("counts reached over eligible per kind, in ORG_KINDS order, only kinds with orgs", () => {
    const rows = [
      row({ org_id: "s1", org_kind: "staffing", reached: { admin_in: daysAgo(1) } }),
      row({ org_id: "p1", reached: allReached() }),
      row({ org_id: "p2", contracts_enabled: false, reached: { admin_in: daysAgo(1) } }),
    ];
    const f = funnelByKind(rows);
    expect(f.map((k) => k.kind)).toEqual(["production", "staffing"]);
    const prod = f[0];
    expect(prod.orgCount).toBe(2);
    const contract = prod.cells.find((c) => c.key === "first_contract")!;
    expect(contract).toMatchObject({ reached: 1, eligible: 1, share: 1, label: "First contract" });
    const date = prod.cells.find((c) => c.key === "first_date")!;
    expect(date).toMatchObject({ reached: 1, eligible: 2, share: 0.5 });
    expect(f[1].cells.find((c) => c.key === "first_date")!.label).toBe("First shift");
  });

  it("share is 0 when nobody is eligible", () => {
    const f = funnelByKind([row({ booking_flow_enabled: false })]);
    expect(f[0].cells.find((c) => c.key === "first_ask")).toMatchObject({ reached: 0, eligible: 0, share: 0 });
  });

  it("returns nothing for no rows", () => {
    expect(funnelByKind([])).toEqual([]);
  });
});

describe("daysText", () => {
  it("says day for one and days otherwise", () => {
    expect([0, 1, 23].map(daysText)).toEqual(["0 days", "1 day", "23 days"]);
  });
});

describe("Berlin calendar days", () => {
  const morning = new Date("2026-12-02T09:00:00Z"); // 10:00 Berlin, Dec 2

  it("counts a step at 23:30 Berlin yesterday as 1 day, not 0", () => {
    const p = orgProgress(row({ reached: { org_created: "2026-12-01T22:30:00Z" } }), morning);
    expect(p.daysStuck).toBe(1);
  });

  it("counts a step at 00:30 Berlin today as 0 days although it was yesterday in UTC", () => {
    const p = orgProgress(row({ reached: { org_created: "2026-12-01T23:30:00Z" } }), morning);
    expect(p.daysStuck).toBe(0);
  });

  it("dates a tooltip by the Berlin day", () => {
    expect(stepDateText("2026-11-08T23:30:00Z")).toBe(formatDateDMY("2026-11-09"));
    expect(stepDateText("2026-11-08T12:00:00Z")).toBe(formatDateDMY("2026-11-08"));
  });
});

describe("workspace calendar days", () => {
  const morning = new Date("2026-12-02T09:00:00Z");

  it("counts a step at 23:30 London yesterday as 1 day for a London org", () => {
    // 23:30 UTC on Dec 1 is 00:30 Dec 2 in Berlin but still Dec 1 in London.
    const reached = { org_created: "2026-12-01T23:30:00Z" };
    expect(orgProgress(row({ reached }), morning).daysStuck).toBe(0);
    expect(orgProgress(row({ reached, time_zone: "Europe/London" }), morning).daysStuck).toBe(1);
  });

  it("dates a tooltip by the org's day", () => {
    expect(stepDateText("2026-11-08T23:30:00Z", "Europe/London")).toBe(formatDateDMY("2026-11-08"));
    expect(stepDateText("2026-11-09T03:00:00Z", "America/New_York")).toBe(formatDateDMY("2026-11-08"));
  });
});

describe("currentDotTone", () => {
  it("matches the For pill once it turns amber or red, and is amber before that", () => {
    const at = (d: number) => orgProgress(row({ reached: { org_created: daysAgo(d) } }), NOW);
    expect(currentDotTone(at(1))).toBe("waiting");
    expect(currentDotTone(at(5))).toBe("waiting");
    expect(currentDotTone(at(20))).toBe("risk");
  });
});

describe("stepHint", () => {
  it("explains that First yes counts an accepted offer as well as a confirmation", () => {
    expect(stepHint("first_yes")).toBe("An offer was accepted or a booking was confirmed, whoever did it.");
  });
  it("has no hint for self-explanatory steps", () => {
    expect(stepHint("first_date")).toBeNull();
  });
});
