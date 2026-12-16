import { describe, it, expect } from "vitest";
import { resources } from "@/i18n";
import { RUN_OF_SHOW_ERROR_KEYS } from "./errors";

function lookup(tree: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>(
    (node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined),
    tree,
  );
}

describe("run of show error keys", () => {
  it("lists every key once", () => {
    expect(new Set(RUN_OF_SHOW_ERROR_KEYS).size).toBe(RUN_OF_SHOW_ERROR_KEYS.length);
    expect(RUN_OF_SHOW_ERROR_KEYS).toHaveLength(19);
  });

  it.each(["en", "de"] as const)("every key resolves to copy in %s", (lang) => {
    for (const key of RUN_OF_SHOW_ERROR_KEYS) {
      const value = lookup(resources[lang].runOfShow, key);
      expect(typeof value, `${lang} ${key}`).toBe("string");
      expect((value as string).length).toBeGreaterThan(0);
    }
  });
});
