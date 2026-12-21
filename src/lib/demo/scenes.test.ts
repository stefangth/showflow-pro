import { describe, it, expect } from 'vitest';
import { ROUTES } from '@/config/app.config';
import { SEASON_HANDOVER, CUE_IDS } from './scenes';

describe('SEASON_HANDOVER', () => {
  it('has exactly 7 scenes', () => {
    expect(SEASON_HANDOVER).toHaveLength(7);
  });

  it('has unique ids and valid cue references', () => {
    const ids = SEASON_HANDOVER.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SEASON_HANDOVER) {
      expect(s.route).toMatch(/^\//);
      expect(['admin', 'producer', 'artist']).toContain(s.persona);
      expect(s.estMin).toBeGreaterThan(0);
      expect(s.title.en).not.toBe('');
      expect(s.title.de).not.toBe('');
      expect(s.say.en).not.toBe('');
      expect(s.say.de).not.toBe('');
      expect(s.title.en).not.toBe(s.title.de);
      expect(s.say.en).not.toBe(s.say.de);
      s.cues.forEach((c) => expect(CUE_IDS).toContain(c));
    }
  });

  it('scene 3 (holds-expire) carries the offer-expiry cue sequence', () => {
    const scene = SEASON_HANDOVER.find((s) => s.id === 'holds-expire');
    expect(scene?.cues).toEqual([
      'artist_accepts_offer',
      'run_clock_to_1700',
      'drop_notifications',
    ]);
  });

  // Owner decision 2026-12-01: accepted holds never expire in the product, only
  // unanswered offers do. Scene 3 must not claim otherwise.
  it('scene 3 tells the truth: unanswered offers run out, not holds', () => {
    const scene = SEASON_HANDOVER.find((s) => s.id === 'holds-expire');
    expect(scene?.title.en).toBe('Two offers run out at 17:00');
    expect(scene?.say.en).toContain('never answered');
    expect(scene?.say.en).toContain('offers run out at 17:00');
    expect(scene?.say.en).not.toMatch(/\bholds?\b/i);
    expect(scene?.say.de).not.toMatch(/Vormerkung/);
  });

  it('scene 5 (hire-order) carries the fill + issue cue sequence', () => {
    const scene = SEASON_HANDOVER.find((s) => s.id === 'hire-order');
    expect(scene?.cues).toEqual(['fill_date', 'issue_hire_order']);
  });

  it('every cue scene routes to a page where its cue is visible', () => {
    const route = (id: string) => SEASON_HANDOVER.find((s) => s.id === id)?.route;
    expect(route('season-stands')).toBe(ROUTES.DASHBOARD);
    expect(route('holds-expire')).toBe(ROUTES.DASHBOARD);
    expect(route('hire-order')).toBe(ROUTES.DASHBOARD);
    expect(route('leave-sandbox')).toBe(ROUTES.DASHBOARD);
    expect(route('your-rules')).toBe(`${ROUTES.SETTINGS}?tab=booking`);
  });

  it('say-lines name no seed entity the cues do not pin', () => {
    for (const s of SEASON_HANDOVER) {
      for (const name of ['Anna', 'Faust', 'Macbeth', 'Hamlet', 'Elisa', 'Marco']) {
        expect(s.say.en).not.toContain(name);
        expect(s.say.de).not.toContain(name);
      }
    }
  });
});

describe('scene 3 talk track', () => {
  it('mentions the ladder and Cast 2 in both languages', () => {
    const scene = SEASON_HANDOVER.find((s) => s.id === 'holds-expire')!;
    expect(scene.say.en).toContain('one click opens these dates up to Cast 2.');
    expect(scene.say.de).toContain('Ein Klick holt Cast 2 mit dazu.');
  });
});

describe('demo highlight spots', () => {
  it('every scene spot and cue spot is a registered anchor', async () => {
    const { DEMO_ANCHORS } = await import('./anchors');
    const { CUE_SPOTS } = await import('./scenes');
    for (const s of SEASON_HANDOVER) if (s.spot) expect(DEMO_ANCHORS).toContain(s.spot);
    for (const spot of Object.values(CUE_SPOTS)) expect(DEMO_ANCHORS).toContain(spot);
  });

  it('scene spots follow the design table', () => {
    expect(SEASON_HANDOVER.map((s) => s.spot)).toEqual([
      'today.header',
      'bookings.needsYou',
      'today.feed',
      'availability.asks',
      'today.feed',
      'settings.responseWindow',
      undefined,
    ]);
  });

  it('cue spots follow the design table', async () => {
    const { CUE_SPOTS } = await import('./scenes');
    expect(CUE_SPOTS).toEqual({
      artist_accepts_offer: 'today.feedRow',
      run_clock_to_1700: 'today.atRisk',
      drop_notifications: 'nav.bell',
      fill_date: 'nav.contracts',
      issue_hire_order: 'demo.outbox',
    });
  });

  it('anchorProps joins ids and omits empty', async () => {
    const { anchorProps } = await import('./anchors');
    expect(anchorProps('today.feedRow', ['a', 'b'])).toEqual({ 'data-demo-anchor': 'today.feedRow', 'data-demo-ids': 'a b' });
    expect(anchorProps('nav.bell')).not.toHaveProperty('data-demo-ids');
    expect(anchorProps('nav.bell', [])).not.toHaveProperty('data-demo-ids');
  });
});

describe('scriptFor (sport demo)', () => {
  it('returns the theatre script for production and staffing', async () => {
    const { scriptFor } = await import('./scenes');
    expect(scriptFor('production')).toBe(SEASON_HANDOVER);
    expect(scriptFor('staffing')).toBe(SEASON_HANDOVER);
  });

  it('keeps the same beats: ids, routes, personas, cues and spots', async () => {
    const { scriptFor } = await import('./scenes');
    const pick = (s: (typeof SEASON_HANDOVER)[number]) => [s.id, s.route, s.persona, s.cues, s.spot, s.estMin];
    expect(scriptFor('sport').map(pick)).toEqual(SEASON_HANDOVER.map(pick));
  });

  it('names the seeded sport people and the guest roster', async () => {
    const { scriptFor } = await import('./scenes');
    const holds = scriptFor('sport').find((s) => s.id === 'holds-expire')!;
    expect(holds.say.en).toContain('Aaliyah was asked last night.');
    expect(holds.say.en).toContain('one click opens these games up to the guest roster.');
    expect(holds.say.de).toContain('Ben wurde gestern Abend gefragt.');
    expect(holds.say.de).toContain('Ein Klick holt den Gastkader mit dazu.');
  });

  it('says no theatre word', async () => {
    const { scriptFor } = await import('./scenes');
    for (const s of scriptFor('sport')) {
      for (const text of [s.title.en, s.title.de, s.say.en, s.say.de]) {
        expect(text).not.toMatch(/\bartists?\b|Cast 2|Engagementvertrag|Yasmin/i);
      }
    }
  });

  it('labels the cues in sport words', async () => {
    const { cueLabel } = await import('./scenes');
    expect(cueLabel('artist_accepts_offer', 'en', 'sport')).toBe('Contractor accepts');
    expect(cueLabel('artist_accepts_offer', 'de', 'sport')).toBe('Auftragnehmer sagt zu');
    expect(cueLabel('issue_hire_order', 'de', 'sport')).toBe('Vertrag ausstellen');
    expect(cueLabel('issue_hire_order', 'de')).toBe('Engagementvertrag ausstellen');
  });
});
