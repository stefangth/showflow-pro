import { describe, it, expect } from "vitest";
import i18n from "@/i18n";
import { applyVocabulary } from "@/features/i18n/vocabulary";
import { ORG_KINDS, VOCABULARY, interpolateVocabulary, type OrgKind } from "@/lib/orgKind";
import type { Lang } from "@/i18n/config";
import { HELP_ITEMS } from "@/lib/help/items";
import { GLOSSARY } from "@/lib/help/glossary";
import { MINIS } from "@/lib/minis";
import { TERMS, termLabel, type TermKey } from "@/i18n/terms";
import { resolveEmailCopy } from "@/lib/emailTemplates/emailCopy";
import { resolveHireOrderCopy } from "@/lib/hireOrders/pdf/pdfCopy";

const LANGS: Lang[] = ["en", "de"];

function leaves(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") out.push(node);
  else if (Array.isArray(node)) node.forEach((v) => leaves(v, out));
  else if (node && typeof node === "object") Object.values(node).forEach((v) => leaves(v, out));
  return out;
}

/** The run of show module's name, read through the real i18next setup, per workspace type. */
async function render(kind: OrgKind, lang: Lang, ns: string, key: string): Promise<string> {
  await i18n.changeLanguage(lang);
  applyVocabulary(i18n, kind, lang);
  return i18n.t(key, { ns, lng: lang });
}

describe("run of show is a vocabulary word", () => {
  it("the module title reads 'Game day rundown' under sport and 'Run of show' under production", async () => {
    for (const [ns, key] of [
      ["bookings", "calendar.runOfShow.title"],
      ["settingsRolesRights", "capabilityGroups.runOfShow"],
    ] as const) {
      expect(await render("sport", "en", ns, key), `${ns}.${key}`).toBe("Game day rundown");
      expect(await render("production", "en", ns, key), `${ns}.${key}`).toBe("Run of show");
      expect(await render("staffing", "en", ns, key), `${ns}.${key}`).toBe("Run of show");
    }
  });

  it("the run of show page copy follows the kind", async () => {
    expect(await render("sport", "en", "runOfShow", "templates.panelTitle")).toBe("Start this game day rundown");
    expect(await render("production", "en", "runOfShow", "templates.panelTitle")).toBe("Start this run of show");
  });

  it("a sentence mid-line takes the lower case word", async () => {
    expect(await render("sport", "en", "bookings", "calendar.runOfShow.create")).toBe("Create game day rundown");
    expect(await render("production", "en", "bookings", "calendar.runOfShow.create")).toBe("Create run of show");
  });

  it("German title follows the kind", async () => {
    expect(await render("sport", "de", "bookings", "calendar.runOfShow.title")).toBe("Spieltag-Ablauf");
    expect(await render("production", "de", "bookings", "calendar.runOfShow.title")).toBe("Ablaufplan");
  });

  for (const kind of ORG_KINDS) {
    for (const lang of LANGS) {
      const vocab = VOCABULARY[kind][lang];

      it(`Help, glossary, term labels and minis leave no {{ }} behind (${kind} / ${lang})`, () => {
        const texts = [
          ...HELP_ITEMS.flatMap((i) => [i.q[lang], i.a[lang]]),
          ...GLOSSARY.flatMap((g) => [g.def[lang], g.short?.[lang] ?? ""]),
          ...leaves(Object.values(MINIS).map((m) => JSON.parse(JSON.stringify(m)))).filter((t) => t),
          ...(Object.keys(TERMS) as TermKey[]).map((k) => termLabel(k, lang, kind)),
        ];
        const rendered = texts.map((t) => interpolateVocabulary(t, vocab));
        expect(rendered.filter((t) => t.includes("{{"))).toEqual([]);
      });

      it(`email and PDF copy leave no vocabulary token behind (${kind} / ${lang})`, () => {
        const email = Object.values(resolveEmailCopy(null, lang, vocab));
        const pdf = Object.values(resolveHireOrderCopy(null, lang, vocab));
        // Runtime tokens ({{orgName}}, {{venue}}, ...) are filled later; a vocabulary key never is.
        const vocabToken = new RegExp(`\\{\\{(${Object.keys(vocab).join("|")})\\}\\}`);
        expect([...email, ...pdf].filter((t) => vocabToken.test(t))).toEqual([]);
      });
    }
  }

  it("the glossary card for the module is named by the vocabulary word", () => {
    expect(termLabel("runOfShow", "en", "sport")).toBe("Game day rundown");
    expect(termLabel("runOfShow", "de", "sport")).toBe("Spieltag-Ablauf");
    expect(termLabel("runOfShow", "en", "production")).toBe("Run of show");
    expect(termLabel("runOfShow", "de", "staffing")).toBe("Ablaufplan");
  });
});
