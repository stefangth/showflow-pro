import { QUICK_START, type OrgKind, type QuickStartStepKey } from "@/lib/orgKind";

export type { QuickStartStepKey };

export interface QuickStartDate {
  id: string;
  showId: string;
  date: string;
  cityId: string | null;
  session1: string | null;
  status: string;
}

export interface QuickStartInput {
  kind: OrgKind;
  activeShowIds: string[];
  /** date >= today, any status */
  dates: QuickStartDate[];
  showMainSlots: Record<string, number | null>;
  activeArtistCount: number;
  /** Cities whose priority-1 cast has at least one active member. */
  tier1StaffedCityIds: string[];
  anyAskSent: boolean;
}

export interface QuickStartModel {
  steps: { key: QuickStartStepKey; done: boolean }[];
  targetDate: QuickStartDate | null;
  /** Null when every step is done. */
  nextStep: QuickStartStepKey | null;
  firstAskSent: boolean;
}

/** Earliest upcoming, non-cancelled date that has both a city and a session time. `today` is the workspace day key (`dateKeyIn(orgZone, now)`). */
export function pickTargetDate(dates: QuickStartDate[], today: string): QuickStartDate | null {
  let best: QuickStartDate | null = null;
  for (const d of dates) {
    if (d.status === "cancelled" || d.date < today) continue;
    if (d.cityId === null || !d.session1) continue;
    if (best === null || d.date < best.date) best = d;
  }
  return best;
}

export function composeQuickStart(input: QuickStartInput, today: string): QuickStartModel {
  const target = pickTargetDate(input.dates, today);

  const done: Record<QuickStartStepKey, boolean> = {
    first_catalog: input.activeShowIds.length > 0,
    first_date: target !== null,
    parts: target !== null && (input.showMainSlots[target.showId] ?? 0) >= 1,
    people: input.activeArtistCount >= 1,
    main_cast:
      target !== null && target.cityId !== null && input.tier1StaffedCityIds.includes(target.cityId),
    send: input.anyAskSent,
  };

  const steps = QUICK_START[input.kind].map((key) => ({ key, done: done[key] }));
  return {
    steps,
    targetDate: target,
    nextStep: steps.find((s) => !s.done)?.key ?? null,
    firstAskSent: input.anyAskSent,
  };
}
