import type {
  BookedArtist,
  RunOfShowRowKind,
  RunOfShowRowWithArtists,
} from '@/data/runOfShow';
import { computeTimeline, isUntimed, planDelta, totalSeconds, untimedCount } from './timing';

export type { BookedArtist };

export type RunOfShowViewRow = {
  id: string;
  kind: RunOfShowRowKind;
  title: string;
  durationSeconds: number | null;
  startClock: string | null;
  offsetSeconds: number;
  /** False only for an item left out of timing: its length is shown but not counted. */
  timed: boolean;
  cells: Record<string, string>;
  artists: { artistId: string; name: string; stillBooked: boolean }[];
  /**
   * The library segment the row was inserted from, until someone edits it. Editor only: the
   * read views, exports and share links ignore it. Absent where the source carries no tag.
   */
  sourceSegmentId?: string | null;
};

export type RunOfShowViewInput = {
  rows: RunOfShowRowWithArtists[];
  artistNames: { artist_id: string; name: string }[];
  /** null means unknown (the viewer cannot read bookings): everyone counts as booked. */
  bookedArtistIds: Set<string> | null;
  anchor: string | null;
  plannedMinutes: number | null;
};

const MIN_COLUMN_WIDTH = 80;
const MAX_COLUMN_WIDTH = 480;

function stringCells(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

export function buildRunOfShowView(input: RunOfShowViewInput): {
  rows: RunOfShowViewRow[];
  totalSeconds: number;
  /** Item rows left out of timing. */
  untimedCount: number;
  delta: ReturnType<typeof planDelta>;
} {
  const names = new Map(input.artistNames.map((a) => [a.artist_id, a.name]));
  const timed = input.rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    durationSeconds: r.duration_seconds,
    timed: r.timed !== false,
  }));
  const timeline = computeTimeline(timed, input.anchor);
  const total = totalSeconds(timed);

  const rows = input.rows.map((row, i): RunOfShowViewRow => {
    const artists = row.artistIds
      .map((artistId) => ({
        artistId,
        name: names.get(artistId) ?? '',
        stillBooked: input.bookedArtistIds === null || input.bookedArtistIds.has(artistId),
      }))
      .sort((a, b) => {
        if (a.name === '' && b.name !== '') return 1;
        if (b.name === '' && a.name !== '') return -1;
        return a.name.localeCompare(b.name);
      });
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      durationSeconds: row.duration_seconds,
      startClock: timeline[i].startClock,
      offsetSeconds: timeline[i].offsetSeconds,
      timed: !isUntimed(timed[i]),
      cells: stringCells(row.cells),
      artists,
      sourceSegmentId: row.sourceSegmentId ?? null,
    };
  });

  return {
    rows,
    totalSeconds: total,
    untimedCount: untimedCount(timed),
    delta: planDelta(total, input.plannedMinutes),
  };
}

/**
 * The column that carries the "Not timed" marker of an item left out of timing: Length when
 * shown (A0's place), else Time, else Title, else the first column. Null without columns.
 */
export function notTimedHostKey(columns: readonly { key: string; kind: string }[]): string | null {
  for (const kind of ['duration', 'time', 'title']) {
    const host = columns.find((c) => c.kind === kind);
    if (host) return host.key;
  }
  return columns[0]?.key ?? null;
}

export function clampColumnWidth(px: number): number {
  if (!Number.isFinite(px)) return MIN_COLUMN_WIDTH;
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.round(px)));
}
