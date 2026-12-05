import { describe, expect, it } from 'vitest';
import { GLOSSARY } from './glossary';
import { termLabel } from '@/i18n/terms';

// The at-risk rule is written down once, here; Today's inline term
// explainers and the Help glossary both show this text.
// Spec: docs/superpowers/specs/2026-12-04-today-at-risk-aligned-design.md
describe('glossary: the at-risk rule', () => {
  const def = (term: string) => GLOSSARY.find((g) => g.term === term)?.def;

  it('explains At risk with the shared rule', () => {
    expect(termLabel('atRisk', 'en')).toBe('At risk');
    expect(termLabel('atRisk', 'de')).toBe('Gefährdet');
    const en = def('atRisk')?.en ?? '';
    for (const part of ['main parts', '{{understudies}}', 'deadline', '24 hours']) expect(en).toContain(part);
  });

  it('explains Waiting on answers', () => {
    expect(termLabel('waitingOnAnswers', 'en')).toBe('Waiting on answers');
    expect(termLabel('waitingOnAnswers', 'de')).toBe('Wartet auf Antworten');
    expect(def('waitingOnAnswers')?.de).toBeTruthy();
  });
});

describe('glossary: short texts for inline explainers', () => {
  it('has Filling on its own', () => {
    expect(termLabel('fillingOnOwn', 'en')).toBe('Filling on its own');
    expect(termLabel('fillingOnOwn', 'de')).toBe('Füllt sich von selbst');
  });

  it('gives the Today words a short popover text in both languages', () => {
    for (const term of ['atRisk', 'waitingOnAnswers', 'fillingOnOwn']) {
      const entry = GLOSSARY.find((g) => g.term === term);
      expect(entry && 'short' in entry ? entry.short.en : '', term).toBeTruthy();
      expect(entry && 'short' in entry ? entry.short.de : '', term).toBeTruthy();
    }
  });
});
