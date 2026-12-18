import { describe, it, expect, afterAll } from "vitest";
import i18n from "@/i18n";
import { applyVocabulary } from "@/features/i18n/vocabulary";
import type { OrgKind } from "@/lib/orgKind";
import type { Lang } from "@/i18n/config";

/**
 * The run of show "Start from" picker names the other date. Sport says game; production and
 * staffing keep their wording unchanged (frozen), so the siblings pin it exactly.
 */
const CASES: Array<{ kind: OrgKind; lang: Lang; replace: string; pick: string }> = [
  { kind: "production", lang: "en", replace: "Replace from another date", pick: "Pick another date" },
  { kind: "staffing", lang: "en", replace: "Replace from another date", pick: "Pick another date" },
  { kind: "sport", lang: "en", replace: "Replace from another game", pick: "Pick another game" },
  { kind: "production", lang: "de", replace: "Von anderem Termin ersetzen", pick: "Anderen Termin wählen" },
  { kind: "staffing", lang: "de", replace: "Von anderem Termin ersetzen", pick: "Anderen Termin wählen" },
  { kind: "sport", lang: "de", replace: "Von anderem Spiel ersetzen", pick: "Anderes Spiel wählen" },
];

describe("run of show copy picker names the date per workspace kind", () => {
  afterAll(async () => {
    applyVocabulary(i18n, "production", "en");
    await i18n.changeLanguage("en");
  });

  for (const { kind, lang, replace, pick } of CASES) {
    it(`${kind}/${lang}`, async () => {
      await i18n.changeLanguage(lang);
      applyVocabulary(i18n, kind, lang);
      expect(i18n.t("copy.replaceFrom", { ns: "runOfShow" })).toBe(replace);
      expect(i18n.t("copy.pickAnother", { ns: "runOfShow" })).toBe(pick);
    });
  }
});
