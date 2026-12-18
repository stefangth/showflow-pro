import { describe, it, expect, beforeAll, afterAll } from "vitest";
import i18n, { resources } from "@/i18n";
import { applyVocabulary } from "@/features/i18n/vocabulary";
import { VOCABULARY, interpolateVocabulary } from "@/lib/orgKind";
import { TERMS, termLabel, type TermKey } from "@/i18n/terms";
import { HELP_ITEMS } from "@/lib/help/items";
import { GLOSSARY } from "@/lib/help/glossary";
import { MINIS } from "@/lib/minis";
import { resolveEmailCopy } from "@/lib/emailTemplates/emailCopy";
import { resolveHireOrderCopy } from "@/lib/hireOrders/pdf/pdfCopy";

/**
 * German sport grammar gate. Under the sport vocabulary, German copy picks its nouns from
 * a table whose genders differ from production's (Spiel n, Event n, Auftragnehmer m,
 * Saison f, Kader m, Ersatz m, Rolle f, Vertrag m, Spieltag-Ablauf m), so an article or
 * adjective ending written for a production noun reads wrong. This renders every German
 * string a sport org can see and fails, one line per offender with its key path, on any
 * banned article/noun pairing or leftover placeholder.
 */
const SPORT = VOCABULARY.sport.de;
const VOCAB_TOKEN = new RegExp(`\\{\\{\\s*(${Object.keys(SPORT).join("|")})\\s*[,}]`);

// "(?![\w-])" keeps compounds ("der Event-Liste", "die Saison-Ansicht") and plurals ("Spiele") out.
const BANNED: { name: string; re: RegExp }[] = [
  { name: "retired planner role word", re: /Game[ -]Ops/ },
  { name: "wrong article before neuter Spiel/Event", re: /\b(der|die|den|einen|eine|keine|keinen|deine|deinen|seine|ihre)\s+(Spiel|Event)(?![\w-])/i },
  {
    name: "wrong article before masculine Auftragnehmer/Kader/Vertrag/Ersatz/Spieltag-Ablauf",
    // Auftragnehmer and Kader are also their own plural, so `die`/`keine` before them is valid
    // ("keine Kader", "die Auftragnehmer") and cannot be told from the singular error by pattern;
    // only `das`/`eine` are unambiguous there. The nouns with a distinct plural (Vertrag,
    // Ersatz, Spieltag-Ablauf) are checked for `die`/`keine` too.
    re: /\b(?:(?:das|eine)\s+(?:Auftragnehmer|Kader|Vertrag|Ersatz|Spieltag-Ablauf)|(?:die|keine)\s+(?:Vertrag|Ersatz|Spieltag-Ablauf))(?![\w-])/i,
  },
  // `der Saison` / `der Rolle` are correct (genitive, dative), so `der` is not listed.
  { name: "wrong article before feminine Saison/Rolle", re: /\b(den|dem|das|einen|ein|keinen|deinen)\s+(Saison|Rolle)(?![\w-])/i },
  { name: "dative plural without -n (Spiele)", re: /\b(mit|in|bei|zu|von|aus|nach|den|deinen|keinen|allen|seinen|ihren)\s+Spiele(?![\w-])/i },
];

/** Offenders for one rendered string, as "<where>: <rule> -> <excerpt>" lines. */
function offences(where: string, text: string): string[] {
  const out: string[] = [];
  for (const { name, re } of BANNED) {
    const m = text.match(re);
    if (m) out.push(`${where}: ${name} -> "${m[0]}"`);
  }
  // A vocabulary variable the sport table did not fill, or a nested sibling that does not exist.
  if (VOCAB_TOKEN.test(text)) out.push(`${where}: leftover vocabulary placeholder -> ${text.match(VOCAB_TOKEN)![0]}`);
  if (/\$t\(|_sport\b/.test(text)) out.push(`${where}: unresolved _sport sibling (missing key)`);
  return out;
}

function leaves(node: unknown, path = "", out: Record<string, string> = {}): Record<string, string> {
  if (typeof node === "string") out[path] = node;
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) leaves(v, path ? `${path}.${k}` : k, out);
  return out;
}

const PLURAL = /_(one|other)$/;
const SIBLING = /_(production|staffing|sport)(_one|_other)?$/;

describe("german sport grammar", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("de");
    applyVocabulary(i18n, "sport", "de");
  });
  afterAll(async () => {
    applyVocabulary(i18n, "production", "en");
    await i18n.changeLanguage("en");
  });

  it("every German catalog string reads correctly under the sport vocabulary", () => {
    const found: string[] = [];
    for (const ns of Object.keys(resources.de) as (keyof typeof resources.de)[]) {
      const seen = new Set<string>();
      for (const key of Object.keys(leaves(resources.de[ns]))) {
        if (SIBLING.test(key)) continue; // reached through its base key
        const base = key.replace(PLURAL, "");
        if (seen.has(base)) continue;
        if (base !== key) {
          seen.add(base);
          for (const count of [1, 3]) found.push(...offences(`${ns}.${base} (count ${count})`, i18n.t(base, { ns, lng: "de", count })));
        } else {
          found.push(...offences(`${ns}.${key}`, i18n.t(key, { ns, lng: "de" })));
        }
      }
    }
    expect(found.length, `${found.length} sport grammar offenders:\n${found.join("\n")}`).toBe(0);
  });

  it("every Help item, glossary entry and mini reads correctly", () => {
    const render = (text: string) => interpolateVocabulary(text, SPORT);
    const found: string[] = [];
    for (const item of HELP_ITEMS) {
      found.push(...offences(`help ${item.id} q`, render(item.q.de)), ...offences(`help ${item.id} a`, render(item.a.de)));
    }
    for (const entry of GLOSSARY) {
      found.push(...offences(`glossary ${entry.term} def`, render(entry.def.de)));
      if (entry.short) found.push(...offences(`glossary ${entry.term} short`, render(entry.short.de)));
    }
    for (const key of Object.keys(TERMS) as TermKey[]) found.push(...offences(`term ${key}`, termLabel(key, "de", "sport")));
    for (const [page, def] of Object.entries(MINIS)) {
      found.push(...offences(`mini ${page} eyebrow`, render(def.eyebrow.de)));
      if (def.subnote) found.push(...offences(`mini ${page} subnote`, render(def.subnote.de)));
      for (const [role, steps] of Object.entries(def.variants)) {
        steps.forEach((step, i) => {
          found.push(...offences(`mini ${page}.${role}[${i}] label`, render(step.label.de)), ...offences(`mini ${page}.${role}[${i}] text`, render(step.text.de)));
        });
      }
    }
    expect(found.length, `${found.length} sport grammar offenders:\n${found.join("\n")}`).toBe(0);
  });

  it("every German email and hire-order PDF string reads correctly under sport", () => {
    const found: string[] = [];
    for (const [k, v] of Object.entries(resolveEmailCopy(undefined, "de", SPORT))) found.push(...offences(`email ${k}`, v));
    for (const [k, v] of Object.entries(resolveHireOrderCopy(undefined, "de", SPORT))) found.push(...offences(`pdf ${k}`, v));
    expect(found.length, `${found.length} sport grammar offenders:\n${found.join("\n")}`).toBe(0);
  });

  it("sport German emails say Spiel in headings and Auftragnehmer in the PDF, nothing else changes", () => {
    const email = resolveEmailCopy(undefined, "de", SPORT);
    expect(email["offer-immediate.intro"]).toContain("das Spiel ist für Dich reserviert");
    expect(email["offer-immediate.intro"]).toContain("kein anderes Spiel");
    expect(email["offer-expiry-reminder.introSingular"]).toContain("um Dir das Spiel zu sichern");
    expect(email["offer-expiry-reminder.headingSingular"]).toBe("Dieses Spiel braucht bald eine Antwort");
    expect(email["tier-at-risk.heading"]).toBe("Dieses Spiel ist gefährdet");
    const pdf = resolveHireOrderCopy(undefined, "de", SPORT);
    expect(pdf.party_artist_label).toBe("Engagierter Auftragnehmer, der Auftragnehmer");
    expect(pdf.signature_for_artist).toBe("Der Auftragnehmer · {{artistName}}");
    // production and staffing German keep the literal defaults
    const prod = resolveEmailCopy(undefined, "de", VOCABULARY.production.de);
    expect(prod["tier-at-risk.heading"]).toBe("Dieser Termin ist gefährdet");
    expect(resolveHireOrderCopy(undefined, "de", VOCABULARY.staffing.de).party_artist_label).toBe("Engagierter Artist, der Artist");
  });

  it("renders the fixed sport strings", () => {
    expect(i18n.t("body.productions.parts", { ns: "getRunningV3", lng: "de", main: 5, understudyCount: 2, understudies: "Ersatzleute" })).toBe("5 Stammkader + 2 Ersatzleute");
    expect(i18n.t("library.templates.offerFirstHint", { ns: "settingsRunOfShow", lng: "en" })).toContain("Picking an Event here");
    expect(i18n.t("showDateForm.pickDate", { ns: "showsDetail", lng: "de" })).toBe("Datum wählen");
    expect(i18n.t("requiredSkillsSection.fromShow", { ns: "showsDetail", lng: "de" })).toBe("Aus der Saison");
  });

  it("the sport Quick start roster name differs from the seeded starter roster", () => {
    // Seeded by seed_org_starter_catalog ("Main roster") and renamed to "Stammkader" when the org picks German.
    expect(i18n.t("mainCast.defaultName", { ns: "quickStart", lng: "de" })).toBe("Spieltagskader");
    expect(i18n.t("mainCast.defaultName", { ns: "quickStart", lng: "de" })).not.toBe("Stammkader");
    expect(i18n.t("mainCast.defaultName", { ns: "quickStart", lng: "en" })).toBe("Game day roster");
    expect(i18n.t("mainCast.defaultName", { ns: "quickStart", lng: "en" })).not.toBe("Main roster");
  });

  describe("count sentences", () => {
    const NS = "sportGrammarTest";
    beforeAll(() => {
      i18n.addResourceBundle("de", NS, { games_one: "{{count}} {{showDate}}", games_other: "{{count}} {{showDates}}", people_one: "{{count}} {{artist}}", people_other: "{{count}} {{artists}}" }, true, true);
    });

    it("renders the singular and the plural of Spiel", () => {
      expect(i18n.t("games", { ns: NS, count: 1 })).toBe("1 Spiel");
      expect(i18n.t("games", { ns: NS, count: 3 })).toBe("3 Spiele");
    });

    it("renders a real catalog count key with the right noun form", () => {
      const key = "stageChain.headline.artistImportedBodyOffers";
      expect(i18n.t(key, { ns: "onboarding", lng: "de", count: 1 })).toContain("1 Spiel als nicht frei markiert");
      expect(i18n.t(key, { ns: "onboarding", lng: "de", count: 3 })).toContain("3 Spiele als nicht frei markiert");
    });

    it("keeps Auftragnehmer identical in both forms, so verbs must carry the number", () => {
      expect(i18n.t("people", { ns: NS, count: 1 })).toBe("1 Auftragnehmer");
      expect(i18n.t("people", { ns: NS, count: 3 })).toBe("3 Auftragnehmer");
    });
  });

  describe("the banned patterns themselves", () => {
    const hits = (s: string) => offences("t", s).length > 0;
    it.each(["der Spiel", "einen Event", "deine Event", "das Kader", "die Vertrag", "eine Auftragnehmer", "den Saison", "einen Rolle", "mit Spiele", "bei Deinen Spiele", "zu Deinen Spiele", "{{runOfShow}} fehlt", "$t(common:x_sport)"])("flags %s", (s) => {
      expect(hits(s)).toBe(true);
    });
    it.each(["das Spiel", "dem Spiel", "in der Saison", "der Event-Liste", "keine Kader", "die Auftragnehmer haben zugesagt", "der Kader", "ein Vertrag", "mit Spielen", "{{count}} Spiele", "{{org}}"])("accepts %s", (s) => {
      expect(hits(s)).toBe(false);
    });
  });
});
