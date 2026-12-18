import type { Lang } from './config';
import { VOCABULARY, DEFAULT_ORG_KIND, type OrgKind, type VocabKey, type Vocabulary } from '@/lib/orgKind';

/**
 * Canonical bilingual glossary of ShowFlow's domain terms. Defined once here and
 * referenced by the Help center now; every app surface localized in phase 2 pulls
 * its term labels from this map, so the whole German UI stays terminologically
 * consistent. Role names (Admin / Produktionsteam / Artist) and proper nouns
 * (ShowFlow, Airtable) are deliberately NOT translated and are not listed here.
 */
export const TERMS = {
  hold:           { en: 'Waiting on you',           de: 'Wartet auf dich' },
  softBooked:     { en: 'Said yes, waiting on you', de: 'Hat zugesagt, wartet auf dich' },
  cast:           { en: 'Cast',                     de: 'Besetzung' },
  tierLadder:     { en: 'Who this date asks',       de: 'Wer bei diesem Termin gefragt wird' },
  responseWindow: { en: 'Answer by',                de: 'Antworten bis' },
  digest:         { en: 'Daily send',               de: 'Täglicher Versand' },
  understudy:     { en: 'Understudy',               de: 'Zweitbesetzung' },
  hireOrder:      { en: 'Contract',                 de: 'Engagementvertrag' },
  voidOrder:      { en: 'Void',                     de: 'Ungültig machen' },
  blockedDate:    { en: 'Not free',                 de: 'Nicht frei' },
  atRisk:         { en: 'At risk',                  de: 'Gefährdet' },
  waitingOnAnswers: { en: 'Waiting on answers',     de: 'Wartet auf Antworten' },
  fillingOnOwn:   { en: 'Filling on its own',       de: 'Füllt sich von selbst' },
  runOfShow:      { en: 'Run of show',              de: 'Ablaufplan' },
} as const satisfies Record<string, Record<Lang, string>>;

export type TermKey = keyof typeof TERMS;

/** Terms whose label is a workspace-type noun; the rest are kind-independent. */
const KIND_TERMS = { cast: 'Cast', understudy: 'Understudy', hireOrder: 'HireOrder', runOfShow: 'RunOfShow' } as const satisfies Partial<Record<TermKey, VocabKey>>;

type KindTermKey = keyof typeof KIND_TERMS;

/** `kind` is REQUIRED for the kind-bound terms (cast, understudy, hireOrder, runOfShow), so a call
 *  that forgets the org's workspace type is a compile error rather than a production default. */
export function termLabel(key: KindTermKey, lang: Lang, kind: OrgKind): string;
export function termLabel(key: TermKey, lang: Lang, kind: OrgKind): string;
export function termLabel(key: Exclude<TermKey, KindTermKey>, lang: Lang): string;
export function termLabel(key: TermKey, lang: Lang, kind: OrgKind = DEFAULT_ORG_KIND): string {
  const vocabKey = (KIND_TERMS as Partial<Record<TermKey, VocabKey>>)[key];
  return vocabKey ? VOCABULARY[kind][lang][vocabKey] : TERMS[key][lang];
}

/** `termLabel` for callers that hold the active vocabulary table rather than
 *  the org kind (the inline `<Term>` reads it from i18next's defaults). */
export function termLabelWithVocabulary(key: TermKey, lang: Lang, vocab: Partial<Vocabulary>): string {
  const vocabKey = (KIND_TERMS as Partial<Record<TermKey, VocabKey>>)[key];
  return (vocabKey && vocab[vocabKey]) || TERMS[key][lang];
}
