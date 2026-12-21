import { describe, it, expect } from 'vitest';
import { HELP_ITEMS } from './items';
import { STAGES } from './stages';
import { GLOSSARY } from './glossary';
import { TERMS } from '@/i18n/terms';
import { SUPPORTED_LANGUAGES } from '@/i18n/config';

const DASH = /[—–]/; // em dash, en dash

describe('help content', () => {
  it('has the expected item count and unique ids', () => {
    expect(HELP_ITEMS.length).toBe(117);
    expect(new Set(HELP_ITEMS.map((i) => i.id)).size).toBe(117);
  });

  it('never uses the removed "open" status', () => {
    expect(HELP_ITEMS.every((i) => i.status === 'new' || i.status === 'ok')).toBe(true);
  });

  it('every item is fully bilingual with a valid stage and role', () => {
    for (const i of HELP_ITEMS) {
      expect(['admin', 'producer', 'artist']).toContain(i.role);
      expect(i.stage).toBeGreaterThanOrEqual(0);
      expect(i.stage).toBeLessThan(STAGES.length);
      for (const lang of SUPPORTED_LANGUAGES) {
        expect(i.q[lang], `${i.id} q.${lang}`).toBeTruthy();
        expect(i.a[lang], `${i.id} a.${lang}`).toBeTruthy();
      }
    }
  });

  it('contains no em/en dashes in any copy', () => {
    for (const i of HELP_ITEMS) {
      for (const lang of SUPPORTED_LANGUAGES) {
        expect(DASH.test(i.q[lang]), `${i.id} q.${lang}`).toBe(false);
        expect(DASH.test(i.a[lang]), `${i.id} a.${lang}`).toBe(false);
      }
    }
  });

  it('every stage and glossary term is fully bilingual', () => {
    for (const s of STAGES) {
      for (const lang of SUPPORTED_LANGUAGES) {
        expect(s.title[lang]).toBeTruthy();
        expect(s.moment[lang]).toBeTruthy();
      }
    }
    for (const g of GLOSSARY) {
      expect(TERMS[g.term], `unknown term ${g.term}`).toBeDefined();
      for (const lang of SUPPORTED_LANGUAGES) expect(g.def[lang]).toBeTruthy();
    }
  });
});

describe('get-running step coverage', () => {
  it('answers every setup step the wizard deep links to', () => {
    // STEP_HELP (src/lib/getRunning/stepHelp.ts) points each of the sixteen steps at one
    // of these ids. Five of them had no entry before, so those steps had nothing to read.
    for (const id of ['A3.13', 'A3.14', 'A3.15', 'A3.16', 'A3.17']) {
      expect(HELP_ITEMS.find((i) => i.id === id), `missing help item ${id}`).toBeTruthy();
    }
  });

  it('spells the brand ShowFlow everywhere', () => {
    for (const i of HELP_ITEMS) {
      const text = [i.q.en, i.q.de, i.a.en, i.a.de].join(' ');
      expect(text, i.id).not.toMatch(/Showflow/);
    }
  });

  it('A3.20 names the automatic team the same way in its question and answer', () => {
    const item = HELP_ITEMS.find((i) => i.id === 'A3.20')!;
    expect(item.q.en).toContain('"Everyone"');
    expect(item.a.en).toContain('"Everyone"');
    expect(item.q.de).toContain('„Alle“');
    expect(item.a.de).toContain('„Alle“');
    expect(item.q.de).not.toContain('Gruppe');
    expect(item.a.en).not.toMatch(/staffing workspace/);
  });
});

describe('German help and singular vocabulary nouns', () => {
  // {{show}} is "Show" (f.) in a production workspace and "Projekt" (n.) in a staffing one, so a
  // singular article before it reads wrong in one of them. Plurals and compounds
  // ("den {{Show}}-Namen") are fine.
  it('puts no singular article directly before {{show}} or {{Show}}', () => {
    const bad = /\b(der|die|das|den|dem|des|eine|einer|einen|einem|ein)\s+\{\{[sS]how\}\}(?!-)/;
    const offenders = HELP_ITEMS.flatMap((item) =>
      [item.q.de, item.a.de].filter((text) => bad.test(text)).map(() => item.id),
    );
    expect(offenders).toEqual([]);
  });
});
