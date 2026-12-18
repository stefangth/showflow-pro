import type { ReactNode } from 'react';
import { VOCABULARY, type Vocabulary } from '@/lib/orgKind';
import { Badge, MiniCard, MiniField, MiniRow, MiniAvatar, MiniButton, MiniWell } from '../atoms';
import { Metric } from '@/components/ui/metric';
import type { ArtContext } from './index';

/** Everything the four pictures print, per story (theatre or game day) and language. */
interface RunOfShowArtText {
  section: string; sectionKind: string; itemKind: string; noteKind: string;
  first: string; firstLength: string; second: string; secondLength: string; note: string;
  session: string; start: string; firstAt: string; secondAt: string; total: string; totalLength: string; onPlan: string;
  show: string; venueDate: string; sameVenue: string; rows: string; rowCount: string; useThis: string;
  crewLink: string; readOnly: string; active: string; expires: string; expiresOn: string; exportFiles: string;
}

const THEATRE_EN: RunOfShowArtText = {
  section: 'Doors and warm-up', sectionKind: 'Section', itemKind: 'Item', noteKind: 'Note',
  first: 'Opening number', firstLength: '12:00', second: 'Scene change', secondLength: '3:00', note: 'Lights hold on blue',
  session: 'Session 1', start: '19:30', firstAt: '19:30', secondAt: '19:42', total: 'Total', totalLength: '1:00:00', onPlan: 'On plan',
  show: 'Gala Night', venueDate: 'Main Hall, 14 Mar', sameVenue: 'Same venue', rows: 'Rows', rowCount: '18', useThis: 'Use this',
  crewLink: 'Crew link', readOnly: 'Read only, no login', active: 'Active', expires: 'Expires', expiresOn: '20 Mar', exportFiles: 'Export PDF or CSV',
};

const THEATRE_DE: RunOfShowArtText = {
  section: 'Einlass und Warm-up', sectionKind: 'Abschnitt', itemKind: 'Punkt', noteKind: 'Notiz',
  first: 'Eröffnungsnummer', firstLength: '12:00', second: 'Umbau', secondLength: '3:00', note: 'Licht bleibt auf Blau',
  session: 'Session 1', start: '19:30', firstAt: '19:30', secondAt: '19:42', total: 'Gesamt', totalLength: '1:00:00', onPlan: 'Im Plan',
  show: 'Galaabend', venueDate: 'Großer Saal, 14. März', sameVenue: 'Gleicher Ort', rows: 'Zeilen', rowCount: '18', useThis: 'Diesen verwenden',
  crewLink: 'Crew-Link', readOnly: 'Nur lesen, ohne Login', active: 'Aktiv', expires: 'Läuft ab', expiresOn: '20. März', exportFiles: 'PDF oder CSV exportieren',
};

/** Sport in English is a US game day (owner, 2026-12-18: sport is demoed mostly in the US). */
const GAME_DAY_EN: RunOfShowArtText = {
  section: 'Pregame', sectionKind: 'Section', itemKind: 'Item', noteKind: 'Note',
  first: 'National anthem', firstLength: '3:00', second: 'Starting lineups', secondLength: '5:00', note: 'Timeouts: cues on the videoboard',
  session: 'Session 1', start: '7:00 PM', firstAt: '7:00 PM', secondAt: '7:03 PM', total: 'Total', totalLength: '2:00:00', onPlan: 'On plan',
  show: 'Regular season game', venueDate: 'Riverside Arena, Mar 14', sameVenue: 'Same venue', rows: 'Rows', rowCount: '11', useThis: 'Use this',
  crewLink: 'Crew link', readOnly: 'Read only, no login', active: 'Active', expires: 'Expires', expiresOn: 'Mar 20', exportFiles: 'Export PDF or CSV',
};

const GAME_DAY_DE: RunOfShowArtText = {
  section: 'Vor dem Spiel', sectionKind: 'Abschnitt', itemKind: 'Punkt', noteKind: 'Notiz',
  first: 'Hymne', firstLength: '3:00', second: 'Vorstellung der Teams', secondLength: '5:00', note: 'Auszeiten: Einspieler auf der Videowand',
  session: 'Session 1', start: '19:00', firstAt: '19:00', secondAt: '19:03', total: 'Gesamt', totalLength: '2:00:00', onPlan: 'Im Plan',
  show: 'Ligaspiel', venueDate: 'Hafenarena, 14. März', sameVenue: 'Gleicher Ort', rows: 'Zeilen', rowCount: '11', useThis: 'Diesen verwenden',
  crewLink: 'Crew-Link', readOnly: 'Nur lesen, ohne Login', active: 'Aktiv', expires: 'Läuft ab', expiresOn: '20. März', exportFiles: 'PDF oder CSV exportieren',
};

const textFor = ({ kind, lang }: ArtContext): RunOfShowArtText =>
  kind === 'sport' ? (lang === 'de' ? GAME_DAY_DE : GAME_DAY_EN) : (lang === 'de' ? THEATRE_DE : THEATRE_EN);

/**
 * The four Run of show-mini illustrations, in step order:
 *   Build the order · Times follow · Start from · Share and export
 * (the artist variant reuses the same four pictures: night, times, rows with you, read only).
 * Token-only likenesses of the real editor. Copy lives in src/lib/minis. Unlike most minis,
 * these pictures show sample rows, so they follow the workspace type (a game day for sport)
 * and the language; English production and staffing keep the original theatre example.
 */
export const runOfShowArt = (
  _vocab: Vocabulary,
  ctx: ArtContext = { kind: 'production', lang: 'en' },
): readonly [ReactNode, ReactNode, ReactNode, ReactNode] => {
  const x = textFor(ctx);
  const showLabel = VOCABULARY[ctx.kind][ctx.lang].Show;
  return [
    // 01 Build the order: rows of different kinds
    <MiniCard key="r1">
      <MiniWell label={x.section} trailing={<Badge variant="neutral">{x.sectionKind}</Badge>} />
      <MiniRow name={x.first} sub={x.itemKind} trailing={<Metric className="text-eyebrow">{x.firstLength}</Metric>} />
      <MiniRow name={x.second} sub={x.itemKind} trailing={<Metric className="text-eyebrow">{x.secondLength}</Metric>} />
      <MiniWell label={x.note} trailing={<Badge variant="neutral">{x.noteKind}</Badge>} />
    </MiniCard>,

    // 02 Times follow: start times computed from the session start
    <MiniCard key="r2">
      <MiniField label={x.session}>
        <Metric>{x.start}</Metric>
      </MiniField>
      <MiniRow name={x.first} trailing={<Metric className="text-eyebrow">{x.firstAt}</Metric>} />
      <MiniRow name={x.second} trailing={<Metric className="text-eyebrow">{x.secondAt}</Metric>} />
      <MiniField label={x.total}>
        <Metric>{x.totalLength}</Metric> <Badge variant="neutral">{x.onPlan}</Badge>
      </MiniField>
    </MiniCard>,

    // 03 Start from: an earlier date of the same show, suggested at the same venue
    <MiniCard key="r3">
      <MiniField label={showLabel}>{x.show}</MiniField>
      <MiniWell label={x.venueDate} trailing={<Badge variant="neutral">{x.sameVenue}</Badge>} />
      <MiniField label={x.rows}>
        <Metric>{x.rowCount}</Metric>
      </MiniField>
      <MiniButton primary>{x.useThis}</MiniButton>
    </MiniCard>,

    // 04 Share and export
    <MiniCard key="r4">
      <MiniRow
        avatar={<MiniAvatar initials="CR" tone="bg-accent-700" />}
        name={x.crewLink}
        sub={x.readOnly}
        trailing={<Badge variant="neutral">{x.active}</Badge>}
      />
      <MiniField label={x.expires}>
        <Metric>{x.expiresOn}</Metric>
      </MiniField>
      <MiniButton>{x.exportFiles}</MiniButton>
    </MiniCard>,
  ];
};
