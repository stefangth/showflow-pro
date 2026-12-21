import { ROUTES } from '@/config/app.config';
import type { Lang } from '@/i18n/config';
import type { DemoAnchor } from './anchors';
import type { OrgKind } from '@/lib/orgKind';

/**
 * The cues the demo engine supports (`run_demo_cue` RPC + demo-ops `cue` action).
 * A scene's `cues` array references these ids in the order the rep should trigger them.
 */
export const CUE_IDS = [
  'artist_accepts_offer',
  'run_clock_to_1700',
  'drop_notifications',
  'fill_date',
  'issue_hire_order',
] as const;

export type CueId = (typeof CUE_IDS)[number];

/** Which role the rep should be viewing the app as while this scene plays. */
export type Persona = 'admin' | 'producer' | 'artist';

export interface Bilingual {
  en: string;
  de: string;
}

/** One beat of the "season handover" demo script: a route, a persona, a talk-track, and cues. */
export interface Scene {
  id: string;
  title: Bilingual;
  route: string;
  persona: Persona;
  /** The teleprompter "Say:" line the rep reads while on this scene. */
  say: Bilingual;
  cues: CueId[];
  estMin: number;
  /** Where the demo highlight points when this scene opens. */
  spot?: DemoAnchor;
}

/**
 * The season-handover script: the standard walkthrough a sales rep runs for a
 * prospective producer, one beat per scene, in order. See spec §6E.
 */
export const SEASON_HANDOVER: Scene[] = [
  {
    id: 'season-stands',
    title: { en: 'Your morning', de: 'Dein Morgen' },
    route: ROUTES.DASHBOARD,
    persona: 'admin',
    say: {
      en: 'This is your morning. Some things need you. Autopilot already handled the rest, and here is the list.',
      de: 'Das ist dein Morgen. Manche Dinge brauchen dich. Den Rest hat Autopilot schon erledigt, und hier ist die Liste.',
    },
    cues: [],
    estMin: 2,
    spot: 'today.header',
  },
  {
    id: 'build-routing',
    title: { en: 'Work the dates board', de: 'Das Terminboard bearbeiten' },
    route: ROUTES.BOOKINGS,
    persona: 'producer',
    say: {
      en: 'This is the dates board. What needs you comes first, and each date that needs you shows how full it is. Open any date to see who is asked next.',
      de: 'Das ist das Terminboard. Was dich braucht, steht oben, und jeder Termin, der dich braucht, zeigt, wie voll er ist. Öffne irgendeinen Termin und sieh, wer als Nächstes gefragt wird.',
    },
    cues: [],
    estMin: 3,
    spot: 'bookings.needsYou',
  },
  {
    id: 'holds-expire',
    title: { en: 'Two offers run out at 17:00', de: 'Zwei Anfragen laufen um 17:00 Uhr ab' },
    route: ROUTES.DASHBOARD,
    persona: 'producer',
    say: {
      en: 'Yasmin was asked last night. Watch her say yes. Two other artists never answered, and their offers run out at 17:00. Nobody chases them, the dates come straight back to you. And the notifications land in your bell. And the ladder knows who is next: one click opens these dates up to Cast 2.',
      de: 'Yasmin wurde gestern Abend gefragt. Schau zu, wie sie zusagt. Zwei andere haben nie geantwortet, und ihre Anfragen laufen um 17:00 Uhr ab. Niemand jagt ihnen hinterher, die Termine kommen direkt zu dir zurück. Und die Benachrichtigungen landen in deiner Glocke. Und die Leiter weiß, wer als Nächstes dran ist: Ein Klick holt Cast 2 mit dazu.',
    },
    cues: ['artist_accepts_offer', 'run_clock_to_1700', 'drop_notifications'],
    estMin: 4,
    spot: 'today.feed',
  },
  {
    id: 'artists-side',
    title: { en: "The artist's side", de: 'Die Seite der Artists' },
    route: ROUTES.AVAILABILITY,
    persona: 'artist',
    say: {
      en: "Now the artist's side. This is what they see: the dates they said yes to, new asks, and the days they marked not free.",
      de: 'Jetzt die Seite der Artists. Das sehen sie: die Termine, zu denen sie zugesagt haben, neue Anfragen und die Tage, an denen sie nicht frei sind.',
    },
    cues: [],
    estMin: 3,
    spot: 'availability.asks',
  },
  {
    id: 'hire-order',
    title: { en: 'Contract, auto drafted', de: 'Engagementvertrag, automatisch entworfen' },
    route: ROUTES.DASHBOARD,
    persona: 'producer',
    say: {
      en: 'The last open part on a date gets taken. Watch the contracts draft themselves. Then send one and see exactly what the artist receives.',
      de: 'Die letzte offene Rolle an einem Termin wird besetzt. Schau zu, wie sich die Engagementverträge von selbst entwerfen. Dann schick einen ab und sieh genau, was die Artistin bekommt.',
    },
    cues: ['fill_date', 'issue_hire_order'],
    estMin: 4,
    spot: 'today.feed',
  },
  {
    id: 'your-rules',
    title: { en: 'Your rules, not ours', de: 'Deine Regeln, nicht unsere' },
    route: `${ROUTES.SETTINGS}?tab=booking`,
    persona: 'admin',
    say: {
      en: 'This is the booking flow. How long an artist has to answer and when the daily digest goes out are settings you change here. Nothing is hardcoded.',
      de: 'Das ist der Buchungsablauf. Wie lange eine Artistin Zeit zum Antworten hat und wann die Tagesübersicht rausgeht, stellst du hier ein. Nichts ist fest einprogrammiert.',
    },
    cues: [],
    estMin: 2,
    spot: 'settings.responseWindow',
  },
  {
    id: 'leave-sandbox',
    title: { en: 'Leave them the sandbox', de: 'Lass ihnen die Sandbox' },
    route: ROUTES.DASHBOARD,
    persona: 'admin',
    say: {
      en: 'Hand them a link they can open for the next two weeks. It is read only, so nothing they click changes your demo. Use the Sandbox link button up top.',
      de: 'Gib ihnen einen Link, den sie zwei Wochen lang offen haben. Er ist nur zum Ansehen, also verändert niemand deine Demo. Nutz den Knopf Sandbox link oben.',
    },
    cues: [],
    estMin: 1,
  },
];

/** What each cue's highlight points at; the rows it changed narrow it by id. */
export const CUE_SPOTS: Record<CueId, DemoAnchor> = {
  artist_accepts_offer: 'today.feedRow',
  run_clock_to_1700: 'today.atRisk',
  drop_notifications: 'nav.bell',
  fill_date: 'nav.contracts',
  issue_hire_order: 'demo.outbox',
};

/** Cues that only work after another cue ran: the toast names the prior one. */
export const CUE_PREREQ: Partial<Record<CueId, CueId>> = { issue_hire_order: 'fill_date' };

/**
 * Rep-facing labels for the cue buttons, bilingual like the rest of the demo script
 * copy (spec §6E). Wired into `src/i18n/copyLint.test.ts` alongside the scene titles
 * and Say-lines so a future dash or non-Du slip here is caught.
 */
export const CUE_LABELS: Record<CueId, Bilingual> = {
  artist_accepts_offer: { en: 'Artist accepts', de: 'Artist sagt zu' },
  run_clock_to_1700: { en: 'Run clock to 17:00', de: 'Uhr auf 17:00 stellen' },
  drop_notifications: { en: 'Drop notifications', de: 'Benachrichtigungen auslösen' },
  fill_date: { en: 'Fill the date', de: 'Termin besetzen' },
  issue_hire_order: { en: 'Issue contract', de: 'Engagementvertrag ausstellen' },
};

/**
 * The sport season's words for the four scenes that name seed people or theatre terms.
 * The names are the people the sport demo seed pins (20261221022127_demo_seed_sport.sql):
 * contractor 6 is asked last night on game 4, Aaliyah Price in English, Ben Schuster in German.
 */
const SPORT_COPY: Record<string, Pick<Scene, 'title' | 'say'>> = {
  'holds-expire': {
    title: { en: 'Two offers run out at 17:00', de: 'Zwei Anfragen laufen um 17:00 Uhr ab' },
    say: {
      en: 'Aaliyah was asked last night. Watch Aaliyah say yes. Two other contractors never answered, and their offers run out at 17:00. Nobody chases them, the games come straight back to you. And the notifications land in your bell. And the ladder knows who is next: one click opens these games up to the guest roster.',
      de: 'Ben wurde gestern Abend gefragt. Schau zu, wie Ben zusagt. Zwei andere Auftragnehmer haben nie geantwortet, und ihre Anfragen laufen um 17:00 Uhr ab. Niemand jagt ihnen hinterher, die Spiele kommen direkt zu dir zurück. Und die Benachrichtigungen landen in deiner Glocke. Und die Leiter weiß, wer als Nächstes dran ist: Ein Klick holt den Gastkader mit dazu.',
    },
  },
  'artists-side': {
    title: { en: "The contractor's side", de: 'Die Seite der Auftragnehmer' },
    say: {
      en: "Now the contractor's side. This is what they see: the games they said yes to, new asks, and the days they marked not free.",
      de: 'Jetzt die Seite der Auftragnehmer. Das sehen sie: die Spiele, zu denen sie zugesagt haben, neue Anfragen und die Tage, an denen sie nicht frei sind.',
    },
  },
  'your-rules': {
    title: { en: 'Your rules, not ours', de: 'Deine Regeln, nicht unsere' },
    say: {
      en: 'This is the booking flow. How long a contractor has to answer and when the daily digest goes out are settings you change here. Nothing is hardcoded.',
      de: 'Das ist der Buchungsablauf. Wie lange ein Auftragnehmer Zeit zum Antworten hat und wann die Tagesübersicht rausgeht, stellst du hier ein. Nichts ist fest einprogrammiert.',
    },
  },
  'hire-order': {
    title: { en: 'Contract, auto drafted', de: 'Vertrag, automatisch entworfen' },
    say: {
      en: 'The last open role on a game gets taken. Watch the contracts draft themselves. Then send one and see exactly what the contractor receives.',
      de: 'Die letzte offene Rolle an einem Spiel wird besetzt. Schau zu, wie sich die Verträge von selbst entwerfen. Dann schick einen ab und sieh genau, was der Auftragnehmer bekommt.',
    },
  },
};

/** The season handover for a sport workspace: the same beats, in sport words. */
export const SPORT_SEASON: Scene[] = SEASON_HANDOVER.map((s) => ({ ...s, ...SPORT_COPY[s.id] }));

/**
 * The demo script for the org's workspace type. Only sport has its own seed
 * (staffing demos still get the theatre season), so only sport has its own words.
 */
export function scriptFor(kind: OrgKind): Scene[] {
  return kind === 'sport' ? SPORT_SEASON : SEASON_HANDOVER;
}

/** Cue labels that differ in a sport workspace. */
export const SPORT_CUE_LABELS: Partial<Record<CueId, Bilingual>> = {
  artist_accepts_offer: { en: 'Contractor accepts', de: 'Auftragnehmer sagt zu' },
  issue_hire_order: { en: 'Issue contract', de: 'Vertrag ausstellen' },
};

/** Resolve a scene's title in the viewer's language, falling back to English. */
export function sceneTitle(scene: Scene, lang: Lang): string {
  return scene.title[lang] ?? scene.title.en;
}

/** Resolve a scene's "Say:" talk-track in the viewer's language, falling back to English. */
export function sceneSay(scene: Scene, lang: Lang): string {
  return scene.say[lang] ?? scene.say.en;
}

/** Resolve a cue button's label in the viewer's language, falling back to English. */
export function cueLabel(cueId: CueId, lang: Lang, kind: OrgKind = 'production'): string {
  const labels = (kind === 'sport' && SPORT_CUE_LABELS[cueId]) || CUE_LABELS[cueId];
  return labels[lang] ?? labels.en;
}
