import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";
import ts from "typescript";
import { createInstance, type i18n as I18n } from "i18next";
import i18n from "@/i18n";
import { applyVocabulary } from "@/features/i18n/vocabulary";
import type { OrgKind, Vocabulary } from "@/lib/orgKind";
import type { Lang } from "./config";
import { interpolateVocabulary, VOCABULARY } from "@/lib/orgKind";
import { termLabel, TERMS, type TermKey } from "./terms";
import { HELP_ITEMS } from "@/lib/help/items";
import { GLOSSARY } from "@/lib/help/glossary";
import { MINIS } from "@/lib/minis";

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

/**
 * Load a module from origin/main so Help, the glossary and the page minis can be rendered "as
 * they were". The TypeScript source comes straight out of git and is transpiled with the
 * TypeScript compiler (esbuild refuses to run under jsdom); `@/` and relative imports resolve
 * against origin/main too. Modules are cached.
 */
const mainModules = new Map<string, Record<string, unknown>>();
function loadMain(path: string): Record<string, unknown> {
  const hit = mainModules.get(path);
  if (hit) return hit;
  const exports: Record<string, unknown> = {};
  mainModules.set(path, exports);
  const js = ts.transpileModule(git(`show origin/main:${path}`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const dir = path.replace(/\/[^/]*$/, "");
  const resolve = (spec: string): string => {
    const base = spec.startsWith("@/") ? `src/${spec.slice(2)}` : new URL(spec, `file:///${dir}/`).pathname.slice(1);
    const norm = base.replace(/\/\.\//g, "/");
    for (const cand of [`${norm}.ts`, `${norm}.tsx`, `${norm}/index.ts`]) {
      try {
        git(`cat-file -e origin/main:${cand}`);
        return cand;
      } catch {
        /* try next */
      }
    }
    throw new Error(`cannot resolve ${spec} from ${path}`);
  };
  const module = { exports };
  new Function("module", "exports", "require", js)(module, exports, (spec: string) => loadMain(resolve(spec)));
  return exports;
}

/** Every string leaf of a plain data structure, keyed by its path. */
function leaves(node: unknown, path = "", out: Record<string, string> = {}): Record<string, string> {
  if (typeof node === "string") out[path] = node;
  else if (Array.isArray(node)) node.forEach((v, i) => leaves(v, `${path}[${i}]`, out));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) leaves(v, path ? `${path}.${k}` : k, out);
  return out;
}

type VocabFn = (text: string, vocab: Vocabulary) => string;

/** Help items, glossary entries, term labels and page minis, rendered the way the app
 *  renders them (interpolateVocabulary over the kind's table), as path -> text. */
function renderPlainCopy(
  src: { help: unknown; glossary: unknown; minis: unknown; terms: Record<string, unknown>; label: (k: TermKey, l: Lang, kind: OrgKind) => string; interp: VocabFn; enVocab: Vocabulary },
  kind: OrgKind,
  lang: Lang,
  vocab: Vocabulary,
): Record<string, string> {
  const out: Record<string, string> = {};
  const add = (prefix: string, data: unknown) => {
    for (const [p, text] of Object.entries(leaves(data))) {
      // Only the viewer's language is rendered; the other language is a different run.
      if (p.endsWith(`.${lang === "en" ? "de" : "en"}`)) continue;
      // A Help item's `surface` chip is an English label in both languages, so it reads the English table.
      out[`${prefix}.${p}`] = src.interp(text, p.endsWith(".surface") ? src.enVocab : vocab);
    }
  };
  // Help is keyed by item id, not array index, so adding an item never shifts the others.
  const helpById = Object.fromEntries((src.help as { id: string }[]).map((item) => [item.id, item]));
  add("help", helpById);
  add("glossary", src.glossary);
  add("minis", src.minis);
  for (const key of Object.keys(src.terms)) out[`termLabel.${key}`] = src.interp(src.label(key as TermKey, lang, kind), vocab);
  return out;
}

/**
 * Rendered key path -> reason (owner + date). Exempts a deliberate change to existing
 * production or staffing text from the diff. Empty by default. A listed key that no longer
 * differs fails the test, so the list cannot rot.
 */
const OWNER_APPROVED_CHANGES: Record<string, string> = {
  "help.A3.21.a.de": "owner approved article-free rewording, 2026-12-18",
  "help.P4.19.a.en": "owner approved rewording, 2026-12-18",
};
/** Allowlisted keys seen as rendered in at least one run (the other language's runs skip them). */
const seenApproved = new Set<string>();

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

run("Help, glossary, term labels and minis render identically to origin/main", () => {
  for (const kind of STABLE_KINDS) {
    for (const lang of LANGS) {
      it(`${kind} / ${lang}`, () => {
        const mainOrgKind = loadMain("src/lib/orgKind.ts") as { VOCABULARY: Record<string, Record<Lang, Vocabulary>>; interpolateVocabulary: VocabFn };
        const mainTerms = loadMain("src/i18n/terms.ts") as { TERMS: Record<string, unknown>; termLabel: (k: TermKey, l: Lang, kind: OrgKind) => string };
        const old = renderPlainCopy(
          {
            help: (loadMain("src/lib/help/items.ts") as { HELP_ITEMS: unknown }).HELP_ITEMS,
            glossary: (loadMain("src/lib/help/glossary.ts") as { GLOSSARY: unknown }).GLOSSARY,
            minis: (loadMain("src/lib/minis/index.ts") as { MINIS: unknown }).MINIS,
            terms: mainTerms.TERMS,
            label: mainTerms.termLabel,
            interp: mainOrgKind.interpolateVocabulary,
            enVocab: mainOrgKind.VOCABULARY[kind].en,
          },
          kind,
          lang,
          mainOrgKind.VOCABULARY[kind][lang],
        );
        const now = renderPlainCopy(
          { help: HELP_ITEMS, glossary: GLOSSARY, minis: MINIS, terms: TERMS, label: termLabel, interp: interpolateVocabulary, enVocab: VOCABULARY[kind].en },
          kind,
          lang,
          VOCABULARY[kind][lang],
        );
        expect(Object.keys(old).length, "rendered nothing, the loader is broken").toBeGreaterThan(300);
        const diffs: string[] = [];
        const mainHelpIds = new Set(Object.keys(old).map((k) => k.match(/^help\.([A-Z]+\d+\.\d+)\./)?.[1]).filter(Boolean));
        const added = new Set<string>();
        const staleAllowances: string[] = [];
        for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
          const helpId = key.match(/^help\.([A-Z]+\d+\.\d+)\./)?.[1];
          if (helpId && !mainHelpIds.has(helpId)) {
            added.add(helpId);
            continue;
          }
          const differs = old[key] !== now[key];
          if (key in OWNER_APPROVED_CHANGES) {
            if (!differs && (key in old || key in now)) staleAllowances.push(key);
            continue;
          }
          if (differs) diffs.push(`${kind}/${lang} ${key}\n  main: ${old[key]}\n  now:  ${now[key]}`);
        }
        for (const [key, reason] of Object.entries(OWNER_APPROVED_CHANGES)) {
          expect(reason.trim().length, `OWNER_APPROVED_CHANGES key ${key} needs a reason (owner + date)`).toBeGreaterThan(0);
          if (key in old || key in now) seenApproved.add(key);
        }
        for (const id of added) console.log(`added: ${id}`);
        expect(staleAllowances, "OWNER_APPROVED_CHANGES lists keys that no longer differ; remove them").toEqual([]);
        expect(diffs.length, `${diffs.length} differences from origin/main:\n${diffs.join("\n")}`).toBe(0);
      });
    }
  }
});

run("OWNER_APPROVED_CHANGES", () => {
  it("lists only keys that were rendered in some run", () => {
    expect([...Object.keys(OWNER_APPROVED_CHANGES)].filter((k) => !seenApproved.has(k))).toEqual([]);
  });
});
