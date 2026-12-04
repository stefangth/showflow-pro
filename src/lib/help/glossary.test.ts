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
