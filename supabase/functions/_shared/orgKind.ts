// Workspace type (org_kind) for the edge runtime. The block between the sentinels is
// GENERATED from src/lib/orgKind.ts by `npm run sync:mirrors`; edit the source and
// regenerate, never hand-edit the block. `resolveOrgKind` below is edge-only.
import type { TypedClient } from "./deps.ts";

// >>> ORG KIND REGISTRY MIRROR (keep byte-identical with the twin file) >>>
export type OrgKind = "production" | "staffing" | "sport";
export type OrgKindLang = "en" | "de";

export const ORG_KINDS: readonly OrgKind[] = ["production", "staffing", "sport"];
export const DEFAULT_ORG_KIND: OrgKind = "production";

export function isOrgKind(v: unknown): v is OrgKind {
  return v === "production" || v === "staffing" || v === "sport";
}

/** Narrow any stored value to an OrgKind; anything unknown is production. */
export function coerceOrgKind(v: unknown): OrgKind {
  return isOrgKind(v) ? v : DEFAULT_ORG_KIND;
}

/** Picker labels. Neutral, plain language; the noun tables below carry the vocabulary. */
export const ORG_KIND_LABELS: Record<OrgKind, Record<OrgKindLang, { title: string; desc: string }>> = {
  production: {
    en: { title: "Live production", desc: "Shows, dates, artists and casts." },
    de: { title: "Live-Produktion", desc: "Shows, Termine, Artists und Besetzungen." },
  },
  staffing: {
    en: { title: "Staffing agency", desc: "Clients, shifts, staff and teams." },
    de: { title: "Personalagentur", desc: "Kunden, Schichten, Teammitglieder und Teams." },
  },
  sport: {
    en: { title: "Sports", desc: "Games, contractors, rosters and seasons." },
    de: { title: "Sport", desc: "Spiele, Auftragnehmer, Kader und Saisons." },
  },
};

/**
 * Vocabulary variables. Four forms per noun because i18next interpolation is plain
 * substitution and sentences start with capitals: lower singular, lower plural,
 * Capital singular, Capital plural. Every (kind, lang) table has the same keys
 * (orgKind.test.ts). PR 2 extends this list during the copy audit.
 */
export type VocabKey =
  | "show" | "shows" | "Show" | "Shows"
  | "showDate" | "showDates" | "ShowDate" | "ShowDates"
  | "artist" | "artists" | "Artist" | "Artists"
  | "production" | "productions" | "Production" | "Productions"
  | "cast" | "casts" | "Cast" | "Casts"
  | "understudy" | "understudies" | "Understudy" | "Understudies"
  | "skill" | "skills" | "Skill" | "Skills"
  | "hireOrder" | "hireOrders" | "HireOrder" | "HireOrders"
  | "roleProducer"
  | "runOfShow" | "runsOfShow" | "RunOfShow" | "RunsOfShow"
  | "kind";

export type Vocabulary = Record<VocabKey, string>;

export const VOCABULARY: Record<OrgKind, Record<OrgKindLang, Vocabulary>> = {
  production: {
    en: {
      show: "show", shows: "shows", Show: "Show", Shows: "Shows",
      showDate: "date", showDates: "dates", ShowDate: "Date", ShowDates: "Dates",
      artist: "artist", artists: "artists", Artist: "Artist", Artists: "Artists",
      production: "production", productions: "productions", Production: "Production", Productions: "Productions",
      cast: "cast", casts: "casts", Cast: "Cast", Casts: "Casts",
      understudy: "understudy", understudies: "understudies", Understudy: "Understudy", Understudies: "Understudies",
      skill: "skill", skills: "skills", Skill: "Skill", Skills: "Skills",
      hireOrder: "contract", hireOrders: "contracts", HireOrder: "Contract", HireOrders: "Contracts",
      roleProducer: "Production Team", runOfShow: "run of show", runsOfShow: "runs of show", RunOfShow: "Run of show", RunsOfShow: "Runs of show",
      kind: "production",
    },
    de: {
      show: "Show", shows: "Shows", Show: "Show", Shows: "Shows",
      showDate: "Termin", showDates: "Termine", ShowDate: "Termin", ShowDates: "Termine",
      artist: "Artist", artists: "Artists", Artist: "Artist", Artists: "Artists",
      production: "Produktion", productions: "Produktionen", Production: "Produktion", Productions: "Produktionen",
      cast: "Besetzung", casts: "Besetzungen", Cast: "Besetzung", Casts: "Besetzungen",
      understudy: "Zweitbesetzung", understudies: "Zweitbesetzungen", Understudy: "Zweitbesetzung", Understudies: "Zweitbesetzungen",
      skill: "Skill", skills: "Skills", Skill: "Skill", Skills: "Skills",
      hireOrder: "Engagementvertrag", hireOrders: "Engagementverträge", HireOrder: "Engagementvertrag", HireOrders: "Engagementverträge",
      roleProducer: "Production Team", runOfShow: "Ablaufplan", runsOfShow: "Ablaufpläne", RunOfShow: "Ablaufplan", RunsOfShow: "Ablaufpläne",
      kind: "production",
    },
  },
  staffing: {
    en: {
      show: "project", shows: "projects", Show: "Project", Shows: "Projects",
      showDate: "shift", showDates: "shifts", ShowDate: "Shift", ShowDates: "Shifts",
      artist: "staff member", artists: "people", Artist: "Staff member", Artists: "People",
      production: "client", productions: "clients", Production: "Client", Productions: "Clients",
      cast: "team", casts: "teams", Cast: "Team", Casts: "Teams",
      understudy: "standby", understudies: "standbys", Understudy: "Standby", Understudies: "Standbys",
      skill: "qualification", skills: "qualifications", Skill: "Qualification", Skills: "Qualifications",
      hireOrder: "work order", hireOrders: "work orders", HireOrder: "Work order", HireOrders: "Work orders",
      roleProducer: "Booking team", runOfShow: "run of show", runsOfShow: "runs of show", RunOfShow: "Run of show", RunsOfShow: "Runs of show",
      kind: "staffing",
    },
    de: {
      show: "Projekt", shows: "Projekte", Show: "Projekt", Shows: "Projekte",
      showDate: "Schicht", showDates: "Schichten", ShowDate: "Schicht", ShowDates: "Schichten",
      artist: "Teammitglied", artists: "Personen", Artist: "Teammitglied", Artists: "Personen",
      production: "Kunde", productions: "Kunden", Production: "Kunde", Productions: "Kunden",
      cast: "Team", casts: "Teams", Cast: "Team", Casts: "Teams",
      understudy: "Ersatz", understudies: "Ersatzkräfte", Understudy: "Ersatz", Understudies: "Ersatzkräfte",
      skill: "Qualifikation", skills: "Qualifikationen", Skill: "Qualifikation", Skills: "Qualifikationen",
      hireOrder: "Arbeitsauftrag", hireOrders: "Arbeitsaufträge", HireOrder: "Arbeitsauftrag", HireOrders: "Arbeitsaufträge",
      roleProducer: "Buchungsteam", runOfShow: "Ablaufplan", runsOfShow: "Ablaufpläne", RunOfShow: "Ablaufplan", RunsOfShow: "Ablaufpläne",
      kind: "staffing",
    },
  },
  sport: {
    en: {
      show: "event", shows: "events", Show: "Event", Shows: "Events",
      showDate: "game", showDates: "games", ShowDate: "Game", ShowDates: "Games",
      artist: "contractor", artists: "contractors", Artist: "Contractor", Artists: "Contractors",
      production: "season", productions: "seasons", Production: "Season", Productions: "Seasons",
      cast: "roster", casts: "rosters", Cast: "Roster", Casts: "Rosters",
      understudy: "standby", understudies: "standbys", Understudy: "Standby", Understudies: "Standbys",
      skill: "role", skills: "roles", Skill: "Role", Skills: "Roles",
      hireOrder: "contract", hireOrders: "contracts", HireOrder: "Contract", HireOrders: "Contracts",
      roleProducer: "Game ops",
      runOfShow: "game day rundown", runsOfShow: "game day rundowns", RunOfShow: "Game day rundown", RunsOfShow: "Game day rundowns",
      kind: "sport",
    },
    de: {
      show: "Event", shows: "Events", Show: "Event", Shows: "Events",
      showDate: "Spiel", showDates: "Spiele", ShowDate: "Spiel", ShowDates: "Spiele",
      artist: "Auftragnehmer", artists: "Auftragnehmer", Artist: "Auftragnehmer", Artists: "Auftragnehmer",
      production: "Saison", productions: "Saisons", Production: "Saison", Productions: "Saisons",
      cast: "Kader", casts: "Kader", Cast: "Kader", Casts: "Kader",
      understudy: "Ersatz", understudies: "Ersatzleute", Understudy: "Ersatz", Understudies: "Ersatzleute",
      skill: "Rolle", skills: "Rollen", Skill: "Rolle", Skills: "Rollen",
      hireOrder: "Vertrag", hireOrders: "Verträge", HireOrder: "Vertrag", HireOrders: "Verträge",
      roleProducer: "Spielleitungsteam",
      runOfShow: "Spieltag-Ablauf", runsOfShow: "Spieltag-Abläufe", RunOfShow: "Spieltag-Ablauf", RunsOfShow: "Spieltag-Abläufe",
      kind: "sport",
    },
  },
};

/**
 * Plain {{name}} substitution from a vocabulary table, for copy that does not go through
 * i18next (Help items, glossary, page minis, and in PR 3 the email and PDF copy maps).
 * Unknown tokens (runtime variables like {{count}}) are left verbatim.
 */
export function interpolateVocabulary(text: string, vocab: Vocabulary): string {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vocab, name) ? vocab[name as VocabKey] : whole,
  );
}
// <<< ORG KIND REGISTRY MIRROR <<<

interface OrgKindRow { org_kind: string | null }

/**
 * The org's workspace type, read from organizations.org_kind. A null org (auth or
 * platform emails with no org context), a missing row, an unknown value, or any read
 * error all resolve to production, so a broken read can never leak the wrong words.
 */
export async function resolveOrgKind(admin: TypedClient, orgId: string | null): Promise<OrgKind> {
  if (!orgId) return DEFAULT_ORG_KIND;
  try {
    const { data, error } = await admin
      .from("organizations")
      .select("org_kind")
      .eq("id", orgId)
      .maybeSingle();
    if (error) return DEFAULT_ORG_KIND;
    return coerceOrgKind((data as OrgKindRow | null)?.org_kind);
  } catch {
    return DEFAULT_ORG_KIND;
  }
}
