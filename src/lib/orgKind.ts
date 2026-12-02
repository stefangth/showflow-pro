// Workspace type ("org_kind"): which vocabulary and presentation an org sees.
// GENERATED MIRROR SOURCE: the block between the sentinels below is copied into
// supabase/functions/_shared/orgKind.ts by `npm run sync:mirrors` (the two runtimes
// cannot share an import). Edit here, then regenerate; never hand-edit the target.
// Spec: docs/superpowers/specs/2026-09-14-org-kind-workspace-type-design.md

// >>> ORG KIND REGISTRY MIRROR (keep byte-identical with the twin file) >>>
export type OrgKind = "production" | "staffing";
export type OrgKindLang = "en" | "de";

export const ORG_KINDS: readonly OrgKind[] = ["production", "staffing"];
export const DEFAULT_ORG_KIND: OrgKind = "production";

export function isOrgKind(v: unknown): v is OrgKind {
  return v === "production" || v === "staffing";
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
      roleProducer: "Production Team", kind: "production",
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
      roleProducer: "Production Team", kind: "production",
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
      roleProducer: "Booking team", kind: "staffing",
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
      roleProducer: "Buchungsteam", kind: "staffing",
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

// Quick start (Get running card): which steps each workspace type sees. Not part of
// the edge mirror above. Spec: docs/superpowers/specs/2026-12-02-quick-start-per-workspace-type-design.md
export type QuickStartStepKey =
  | "first_catalog"
  | "first_date"
  | "parts"
  | "people"
  | "main_cast"
  | "send";

export const QUICK_START: Record<OrgKind, readonly QuickStartStepKey[]> = {
  staffing: ["first_catalog", "first_date", "parts", "people", "send"],
  production: ["first_catalog", "first_date", "parts", "people", "main_cast", "send"],
};
