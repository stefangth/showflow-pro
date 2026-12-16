import { describe, expect, it } from 'vitest';
import type { RunOfShowTemplate } from '@/data/runOfShow';
import { defaultStartFromMode, sortTemplatesForShow } from './startFrom';

const tpl = (id: string, defaultShowId: string | null = null): RunOfShowTemplate => ({
  id, name: id, description: null, rowCount: 1, totalSeconds: 60, columnLabels: [],
  defaultShowId, usedOn: 0, updatedAt: '2026-12-16T00:00:00Z',
});
const base = { hasDefaultTemplate: false, hasSuggestion: false, hasTemplates: false, hasSources: false, canStartBlank: false };

describe('sortTemplatesForShow', () => {
  it('puts the default for this show first and keeps the rest in order', () => {
    const list = [tpl('a'), tpl('b', 'show-2'), tpl('c', 'show-1')];
    expect(sortTemplatesForShow(list, 'show-1').map((t) => t.id)).toEqual(['c', 'a', 'b']);
  });
  it('leaves the list as it is without a show', () => {
    const list = [tpl('a'), tpl('c', 'show-1')];
    expect(sortTemplatesForShow(list, null)).toBe(list);
  });
});

describe('defaultStartFromMode', () => {
  it('opens on the default template first', () => {
    expect(defaultStartFromMode({ ...base, hasDefaultTemplate: true, hasSuggestion: true, hasTemplates: true })).toBe('template');
  });
  it('then on the suggested earlier date', () => {
    expect(defaultStartFromMode({ ...base, hasSuggestion: true, hasSources: true, hasTemplates: true })).toBe('date');
  });
  it('then on the first template, then blank', () => {
    expect(defaultStartFromMode({ ...base, hasTemplates: true, hasSources: true })).toBe('template');
    expect(defaultStartFromMode({ ...base, hasSources: true, canStartBlank: true })).toBe('blank');
  });
  it('falls back to the dates, or nothing', () => {
    expect(defaultStartFromMode({ ...base, hasSources: true })).toBe('date');
    expect(defaultStartFromMode(base)).toBeNull();
  });
});
