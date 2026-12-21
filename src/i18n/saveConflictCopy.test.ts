import { afterEach, describe, it, expect } from "vitest";
import i18n from "@/i18n";
import { applyVocabulary } from "@/features/i18n/vocabulary";
import { DEFAULT_ORG_KIND, type OrgKind } from "@/lib/orgKind";

// The contract save conflict toast is raised from a mutation (outside React), through
// the real i18n singleton. Its `{{hireOrder}}` must read in the active workspace's
// word, exactly as VocabularyBridge sets it, in both languages.
describe("save conflict copy on the real i18n instance", () => {
  afterEach(() => { applyVocabulary(i18n, DEFAULT_ORG_KIND, "en"); });

  const title = (kind: OrgKind, lng: "en" | "de") => {
    applyVocabulary(i18n, kind, lng);
    return i18n.t("hireOrdersPages:saveConflict.title", { lng });
  };

  it("fills in each workspace's word for a contract", () => {
    expect(title("production", "en")).toBe("Someone else changed this contract");
    expect(title("production", "de")).toBe("Jemand anderes hat diesen Engagementvertrag geändert");
    expect(title("staffing", "en")).toBe("Someone else changed this work order");
    expect(title("staffing", "de")).toBe("Jemand anderes hat diesen Arbeitsauftrag geändert");
  });

  it("has the description, the button and the reload error in both languages", () => {
    applyVocabulary(i18n, "production", "de");
    expect(i18n.t("hireOrdersPages:saveConflict.reload", { lng: "de" })).toBe("Neu laden");
    expect(i18n.t("hireOrdersPages:saveConflict.description", { lng: "de" })).toMatch(/^Deine Änderung wurde nicht gespeichert/);
    expect(i18n.t("hireOrdersPages:saveConflict.reloadFailed", { lng: "de" })).not.toMatch(/saveConflict/);
    expect(i18n.t("hireOrdersPages:saveConflict.saveFailed", { lng: "de" }))
      .toBe("Die Änderungen am Engagementvertrag konnten nicht gespeichert werden");
    expect(i18n.t("hireOrdersPages:saveConflict.reloadFailed", { lng: "en" }))
      .toBe("Could not reload. Check your connection and try again.");
  });
});
