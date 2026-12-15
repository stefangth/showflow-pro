import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import i18n from "@/i18n";
import { VOCABULARY } from "@/lib/orgKind";
import { usePublicVocabulary } from "./usePublicVocabulary";

const vars = () => i18n.options.interpolation?.defaultVariables;

describe("usePublicVocabulary", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("applies the org kind vocabulary and resets to production on unmount", () => {
    const { unmount } = renderHook(() => usePublicVocabulary("staffing", true));
    expect(vars()).toBe(VOCABULARY.staffing.en);
    unmount();
    expect(vars()).toBe(VOCABULARY.production.en);
  });

  it("keeps the production default while the kind is unknown", () => {
    renderHook(() => usePublicVocabulary(null, null));
    expect(vars()).toBe(VOCABULARY.production.en);
  });

  it("forces English when German is not allowed, and restores the language on unmount", async () => {
    await i18n.changeLanguage("de");
    const { unmount } = renderHook(() => usePublicVocabulary("production", false));
    expect(i18n.language).toBe("en");
    expect(vars()).toBe(VOCABULARY.production.en);
    unmount();
    expect(i18n.language).toBe("de");
  });

  it("leaves German alone when it is allowed", async () => {
    await i18n.changeLanguage("de");
    renderHook(() => usePublicVocabulary("staffing", true));
    expect(i18n.language).toBe("de");
    expect(vars()).toBe(VOCABULARY.staffing.de);
  });
});
