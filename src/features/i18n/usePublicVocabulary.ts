import { useLayoutEffect } from "react";
import i18n from "@/i18n";
import { DEFAULT_LANGUAGE, isLang, type Lang } from "@/i18n/config";
import { DEFAULT_ORG_KIND, type OrgKind } from "@/lib/orgKind";
import { applyVocabulary } from "./vocabulary";

/**
 * Vocabulary and language for a public page that has no org context: the page learns the org's
 * workspace type and whether German is allowed from the data it loaded (the share snapshot).
 *
 * - `kind` fills `{{artist}}` and friends through the same `applyVocabulary` the app shell uses.
 *   `null` (still loading) keeps the production default.
 * - `allowGerman === false` forces the runtime to English WITHOUT touching the stored language
 *   (the `AppLayout` idiom), so a visitor who is also a user keeps their own setting. `null`
 *   (still loading) leaves the language alone.
 * - On unmount the production vocabulary and the language the visitor came with are restored
 *   (the `VocabularyBridge` cleanup idiom), so no org's words leak into the next page.
 */
export function usePublicVocabulary(kind: OrgKind | null, allowGerman: boolean | null): void {
  // Declared first so it captures the language the visitor arrived with, before the effect below
  // may force English.
  useLayoutEffect(() => {
    const entry = i18n.language;
    return () => {
      if (entry && i18n.language !== entry) void i18n.changeLanguage(entry);
      const lang: Lang = isLang(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;
      applyVocabulary(i18n, DEFAULT_ORG_KIND, lang);
    };
  }, []);

  useLayoutEffect(() => {
    if (allowGerman === false && i18n.language !== "en") void i18n.changeLanguage("en");
    const lang: Lang = isLang(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;
    if (applyVocabulary(i18n, kind ?? DEFAULT_ORG_KIND, lang)) void i18n.changeLanguage(lang);
  }, [kind, allowGerman]);
}
