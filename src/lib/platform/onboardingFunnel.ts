// Onboarding funnel model for the Platform console "Onboarding" tab. Pure: turns the
// platform_onboarding_milestones() rows into per-org progress and per-kind funnels.
// Spec: docs/superpowers/specs/2026-12-02-onboarding-funnel-by-workspace-type-design.md

import { ORG_KINDS, VOCABULARY, type OrgKind, type VocabKey } from "@/lib/orgKind";
import type { Tone } from "@/components/ui/tones";
import { formatDateDMY } from "@/lib/dates";
import { dateKeyIn, DEFAULT_TIME_ZONE, safeZone } from "@/lib/timeZones";

export type StepKey =
  | "org_created" | "admin_in" | "first_catalog" | "first_date" | "first_people"
  | "first_login" | "first_ask" | "first_yes" | "first_contract";

/** A module whose entitlement decides whether a step is in use for an org. */
export type StepModule = "booking_flow" | "hire_orders";

export const ONBOARDING_STEPS: readonly { key: StepKey; module?: StepModule }[] = [
  { key: "org_created" },
  { key: "admin_in" },
  { key: "first_catalog" },
  { key: "first_date" },
  { key: "first_people" },
  { key: "first_login" },
  { key: "first_ask", module: "booking_flow" },
  { key: "first_yes", module: "booking_flow" },
  { key: "first_contract", module: "hire_orders" },
];

const FIXED_LABELS: Partial<Record<StepKey, string>> = {
  org_created: "Org created",
  admin_in: "Admin signed in",
  first_people: "First people added",
  first_login: "Someone has a login",
  first_ask: "First ask sent",
  first_yes: "First yes",
};

/** Steps named after a kind's own noun ("First client", "First shift", "First work order"). */
const VOCAB_LABELS: Partial<Record<StepKey, VocabKey>> = {
  first_catalog: "production",
  first_date: "showDate",
  first_contract: "hireOrder",
};

/** English label of a step in a kind's words. The Platform console is English-only. */
export function stepLabel(key: StepKey, kind: OrgKind): string {
  const vocabKey = VOCAB_LABELS[key];
  return vocabKey ? `First ${VOCABULARY[kind].en[vocabKey]}` : FIXED_LABELS[key]!;
}

/** Extra explanation for steps whose label alone could mislead; null for the rest. */
const STEP_HINTS: Partial<Record<StepKey, string>> = {
  first_yes: "An offer was accepted or a booking was confirmed, whoever did it.",
};

export function stepHint(key: StepKey): string | null {
  return STEP_HINTS[key] ?? null;
}

export interface MilestoneRow {
  org_id: string;
  name: string;
  org_kind: OrgKind;
  booking_flow_enabled: boolean;
  contracts_enabled: boolean;
  /** When the org first opened the shared sample workspace; null if never. */
  sample_opened_at: string | null;
  /** ISO timestamp of the earliest proof of each step, or null when not reached. */
  at: Record<StepKey, string | null>;
  /** The org's workspace zone; days are counted on that calendar. Berlin when absent
   *  (the milestones RPC does not return it yet). */
  time_zone?: string | null;
}

export type StepState = "done" | "current" | "todo" | "off";

export interface OrgProgress {
  row: MilestoneRow;
  steps: { key: StepKey; state: StepState; at: string | null }[];
  /** The lowest step in use that is not reached; null when finished. */
  current: StepKey | null;
  /** Calendar days (the org's workspace zone) since the latest reached step; null when finished. */
  daysStuck: number | null;
  tone: Tone;
  finished: boolean;
}

/** "For" turns amber (waiting) from this many days, red (risk) from RISK_DAYS. */
export const WAITING_DAYS = 3;
export const RISK_DAYS = 14;
const DAY_MS = 86_400_000;

/** Days since the epoch of the calendar day `d` falls on in `zone`. */
function dayNumberIn(zone: string, d: Date): number {
  return Date.parse(`${dateKeyIn(zone, d)}T00:00:00Z`) / DAY_MS;
}

/** A step's date as the app shows dates (day/month/year), on the org's workspace calendar.
 *  `zone` is optional only until OnboardingDots passes the row's `time_zone`. */
export function stepDateText(iso: string, zone: string = DEFAULT_TIME_ZONE): string {
  return formatDateDMY(dateKeyIn(safeZone(zone), new Date(iso)));
}

/** The current step's dot matches the "For" pill once it is amber or red; amber before that. */
export function currentDotTone(p: OrgProgress): Tone {
  return p.tone === "neutral" ? "waiting" : p.tone;
}

function inUse(row: MilestoneRow, module: StepModule | undefined): boolean {
  if (module === "booking_flow") return row.booking_flow_enabled;
  if (module === "hire_orders") return row.contracts_enabled;
  return true;
}

export function orgProgress(row: MilestoneRow, now: Date): OrgProgress {
  const current = ONBOARDING_STEPS.find((s) => inUse(row, s.module) && !row.at[s.key])?.key ?? null;
  const steps = ONBOARDING_STEPS.map(({ key, module }) => {
    const at = row.at[key];
    const state: StepState = !inUse(row, module) ? "off" : at ? "done" : key === current ? "current" : "todo";
    return { key, state, at };
  });

  if (current === null) {
    return { row, steps, current, daysStuck: null, tone: "confirmed", finished: true };
  }

  const latest = Math.max(...steps.filter((s) => s.state === "done").map((s) => Date.parse(s.at!)));
  const since = Number.isFinite(latest) ? latest : Date.parse(row.at.org_created ?? now.toISOString());
  const zone = safeZone(row.time_zone);
  const daysStuck = Math.max(0, dayNumberIn(zone, now) - dayNumberIn(zone, new Date(since)));
  const tone: Tone = daysStuck >= RISK_DAYS ? "risk" : daysStuck >= WAITING_DAYS ? "waiting" : "neutral";
  return { row, steps, current, daysStuck, tone, finished: false };
}

/** "1 day", "23 days". */
export function daysText(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

/** Stuck orgs first (longest first, then by name), finished orgs last. */
export function sortProgress(list: OrgProgress[]): OrgProgress[] {
  return [...list].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? 1 : -1;
    const byDays = (b.daysStuck ?? 0) - (a.daysStuck ?? 0);
    return byDays !== 0 ? byDays : a.row.name.localeCompare(b.row.name);
  });
}

export interface FunnelCell { key: StepKey; label: string; reached: number; eligible: number; share: number }
export interface KindFunnel { kind: OrgKind; orgCount: number; cells: FunnelCell[] }

/** One funnel per kind that has at least one org, in ORG_KINDS order. Each step counts on its own. */
export function funnelByKind(rows: MilestoneRow[]): KindFunnel[] {
  return ORG_KINDS.flatMap((kind) => {
    const ofKind = rows.filter((r) => r.org_kind === kind);
    if (ofKind.length === 0) return [];
    const cells = ONBOARDING_STEPS.map(({ key, module }) => {
      const eligible = ofKind.filter((r) => inUse(r, module));
      const reached = eligible.filter((r) => r.at[key]).length;
      return {
        key,
        label: stepLabel(key, kind),
        reached,
        eligible: eligible.length,
        share: eligible.length === 0 ? 0 : reached / eligible.length,
      };
    });
    return [{ kind, orgCount: ofKind.length, cells }];
  });
}
