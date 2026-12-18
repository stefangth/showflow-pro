import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";
import { createInstance, type i18n as I18n } from "i18next";
import i18n from "@/i18n";
import { applyVocabulary } from "@/features/i18n/vocabulary";
import type { OrgKind, Vocabulary } from "@/lib/orgKind";
import type { Lang } from "./config";

/**
 * Production and staffing orgs must render byte-identically when a new workspace type is
 * added. This test loads origin/main's locale files AND origin/main's VOCABULARY into a
 * fresh i18next instance, renders every key under (kind, lang), renders the same key in
 * the working tree, and FAILS on any difference. Unlike vocabularyDiff.test.ts (a report
 * that never fails), this is the gate. Runs only with VOCAB_DIFF=1 (it shells out to git).
 */
const STABLE_KINDS = ["production", "staffing"] as const satisfies readonly OrgKind[];
const LANGS: Lang[] = ["en", "de"];

function flat(node: unknown, path = "", out: Record<string, string> = {}): Record<string, string> {
  if (typeof node === "string") out[path] = node;
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) flat(v, path ? `${path}.${k}` : k, out);
  return out;
}

function git(args: string): string {
  return execSync(`git ${args}`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

/** origin/main's VOCABULARY: the table is a plain object literal, so cut it out of the
 *  source (dropping the type annotation) and evaluate it as JS. */
function loadMainVocabulary(): Record<string, Record<Lang, Vocabulary>> {
  const src = git("show origin/main:src/lib/orgKind.ts");
  const start = src.indexOf("export const VOCABULARY");
  const end = src.indexOf("export function interpolateVocabulary");
  const body = src.slice(start, end).replace(/^export const VOCABULARY[^=]*=/, "").trim();
  const literal = body.slice(0, body.lastIndexOf("};") + 1);
  return new Function(`return (${literal});`)() as Record<string, Record<Lang, Vocabulary>>;
}

function mainResources(lang: Lang): Record<string, Record<string, unknown>> {
  const files = git(`ls-tree --name-only origin/main src/i18n/locales/${lang}/`).split("\n").filter((f) => f.endsWith(".json"));
  const bundle: Record<string, Record<string, unknown>> = {};
  for (const f of files) bundle[f.replace(/^.*\//, "").replace(/\.json$/, "")] = JSON.parse(git(`show origin/main:${f}`));
  return bundle;
}

async function mainInstance(lang: Lang, vocab: Vocabulary): Promise<I18n> {
  const bundle = mainResources(lang);
  const inst = createInstance();
  await inst.init({
    resources: { [lang]: bundle },
    lng: lang,
    fallbackLng: "en",
    ns: Object.keys(bundle),
    defaultNS: "common",
    returnEmptyString: false,
    interpolation: { escapeValue: false, defaultVariables: vocab },
  });
  return inst;
}

const run = process.env.VOCAB_DIFF ? describe : describe.skip;

run("production and staffing render identically to origin/main", () => {
  for (const kind of STABLE_KINDS) {
    for (const lang of LANGS) {
      it(`${kind} / ${lang}`, async () => {
        const mainVocab = loadMainVocabulary()[kind][lang];
        const before = await mainInstance(lang, mainVocab);
        await i18n.changeLanguage(lang);
        applyVocabulary(i18n, kind, lang);

        const diffs: string[] = [];
        let rendered = 0;
        const mainBundle = mainResources(lang);
        for (const ns of Object.keys(mainBundle)) {
          const keys = Object.keys(flat(mainBundle[ns]));
          // A plural leaf (`x_one`) is also rendered through its base key with counts 1 and 3.
          const calls: { key: string; opts: Record<string, unknown> }[] = keys.map((key) => ({ key, opts: {} }));
          for (const key of keys) {
            const m = key.match(/^(.*)_one$/);
            if (m) for (const count of [0, 1, 2, 3, 11]) calls.push({ key: m[1], opts: { count } });
          }
          for (const { key, opts } of calls) {
            const old = before.t(key, { ns, lng: lang, ...opts });
            const now = i18n.t(key, { ns, lng: lang, ...opts });
            rendered += 1;
            if (now !== old) diffs.push(`${kind}/${lang} ${ns}.${key}${Object.keys(opts).length ? ` (${JSON.stringify(opts)})` : ""}\n  main: ${old}\n  now:  ${now}`);
          }
        }
        expect(rendered, "rendered nothing, the loader is broken").toBeGreaterThan(1000);
        expect(diffs.length, `${diffs.length} differences from origin/main:\n${diffs.join("\n")}`).toBe(0);
      });
    }
  }
});
