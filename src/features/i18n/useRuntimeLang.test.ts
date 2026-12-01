import { describe, it, expect } from 'vitest';
import { toLang } from './useRuntimeLang';

describe('toLang', () => {
  it('maps de and region variants to de', () => {
    expect(toLang('de')).toBe('de');
    expect(toLang('de-DE')).toBe('de');
  });
  it('falls back to en', () => {
    expect(toLang('en')).toBe('en');
    expect(toLang('fr')).toBe('en');
    expect(toLang(undefined)).toBe('en');
  });
});
