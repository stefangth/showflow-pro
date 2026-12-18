import { describe, it, expect } from 'vitest';
import { resources } from './index';
import { ORG_KINDS, type OrgKind } from '@/lib/orgKind';

/** Flatten a nested catalog object to a sorted list of dotted key paths. */
function keyset(obj: unknown, prefix = ''): string[] {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
      keyset(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return [prefix];
}

/** Read one dotted leaf out of a catalog object. */
function leaf(obj: unknown, dotted: string): unknown {
  return dotted.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

// German may carry per-kind sibling keys that English does not need (English uses
// vocabulary variables; German grammar sometimes cannot). The only allowed shape:
//   base key present in both languages, German base value "$t(ns:path_{{kind}})",
//   and one sibling per workspace type (every entry of ORG_KINDS) present in German.
const KIND_SIBLING = new RegExp(`^(.+)_(${ORG_KINDS.join('|')})((?:_(?:one|other))?)$`);

// English is the canonical shape; German must match it key-for-key. `fallbackLng: 'en'`
// would otherwise let a missing German key silently render English in production.
describe('catalog key parity', () => {
  for (const ns of [
    'common', 'help', 'dashboard', 'bookings', 'availability',
    'settings', 'settingsDocs', 'settingsCastsCoverage', 'settingsSkills', 'settingsTrust',
    'settingsAirtable', 'settingsBookingFlow', 'settingsHireOrders', 'settingsRunOfShow', 'settingsEmailTemplates',
    'settingsRolesRights', 'settingsEditor',
    'auth', 'admin', 'artists', 'productions', 'hireOrdersPages', 'showsDetail', 'chats', 'profile',
    'onboarding', 'flowCopy', 'bookingCopy', 'getRunning', 'getRunningV3', 'quickStart', 'seasonImport', 'today', 'demo', 'runOfShow',
  ] as const) {
    it(`de matches en for namespace "${ns}"`, () => {
      const enKeys = keyset(resources.en[ns]).sort();
      const deKeys = keyset(resources.de[ns]).sort();
      const en = new Set(enKeys);
      const de = new Set(deKeys);
      expect(enKeys.filter((k) => !de.has(k)), 'English keys missing in German').toEqual([]);
      // English per-kind siblings (labels that vary by workspace type in both languages)
      // must exist for every ORG_KINDS entry, so no kind falls through to a missing key.
      const enGaps = new Set<string>();
      for (const key of enKeys) {
        const m = key.match(KIND_SIBLING);
        if (!m) continue;
        const [, base, , plural] = m;
        for (const kind of ORG_KINDS) {
          const twin = `${base}_${kind}${plural}`;
          if (!en.has(twin)) enGaps.add(`${ns}.${twin}`);
        }
      }
      const enGapList = [...enGaps].sort();
      expect(enGapList.length, `English kind siblings missing (one per workspace type):\n${enGapList.join('\n')}`).toBe(0);
      const extra = deKeys.filter((k) => !en.has(k));
      const missingSiblings = new Set<string>();
      for (const key of extra) {
        const m = key.match(KIND_SIBLING);
        expect(m, `${ns}.${key}: German-only key that is not a kind sibling`).not.toBeNull();
        const [, base, kind, plural] = m!;
        const baseKey = `${base}${plural}`;
        expect(en.has(baseKey), `${ns}.${key}: base key ${baseKey} missing in English`).toBe(true);
        for (const other of ORG_KINDS.filter((k) => k !== (kind as OrgKind))) {
          const twin = `${base}_${other}${plural}`;
          // Collected, not asserted inline, so the failure lists every gap one per line.
          if (!de.has(twin)) missingSiblings.add(`${ns}.${twin}`);
        }
        const baseValue = leaf(resources.de[ns], baseKey);
        expect(baseValue, `${ns}.${baseKey} must nest its siblings`).toBe(`$t(${ns}:${base}_{{kind}}${plural})`);
      }
      const missingList = [...missingSiblings].sort();
      expect(missingList.length, `German kind siblings missing (one per workspace type):\n${missingList.join('\n')}`).toBe(0);
    });
  }
});
