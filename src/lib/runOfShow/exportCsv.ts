import type { RunOfShowColumn, RunOfShowRowKind } from '@/data/runOfShow';
import { formatDuration } from './timing';
import { visibleColumns, type RunOfShowViewRow } from './viewModel';

/** Translated header labels, passed in so this module stays free of i18n. */
export type RunOfShowExportLabels = {
  time: string;
  duration: string;
  /** Header of the yes or no column that says whether an item counts in the timing. */
  timed: string;
  yes: string;
  no: string;
  kind: string;
  title: string;
  artists: string;
  kinds: Record<RunOfShowRowKind, string>;
};

export type CsvDelimiter = ',' | ';';

/**
 * German spreadsheet apps (Excel with a German locale, Numbers) split CSV on semicolons,
 * so a comma file opens as one column there. English locales expect commas.
 */
export function csvDelimiterFor(lang: string): CsvDelimiter {
  return lang.startsWith('de') ? ';' : ',';
}

// A cell that starts with one of these is run as a formula by spreadsheet apps
// (CSV injection). Cells hold free text typed by any editor, so every value is defused.
const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV field: formula-defused, then quoted when it holds the delimiter, a quote or a line break. */
export function csvCell(value: string, delimiter: CsvDelimiter): string {
  // Some apps trim leading spaces and line breaks before evaluating, so look past them.
  const safe = FORMULA_START.test(value) || FORMULA_START.test(value.trimStart()) ? `'${value}` : value;
  if (safe.includes(delimiter) || /["\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** The start column: the clock time when the sheet has an anchor, otherwise the offset from the start. */
export function rowStartLabel(row: RunOfShowViewRow): string {
  return row.startClock ?? formatDuration(row.offsetSeconds);
}

/** Linked artist names in display order, skipping links whose name could not be read. */
export function rowArtistNames(row: RunOfShowViewRow): string {
  return row.artists
    .map((a) => a.name)
    .filter((name) => name !== '')
    .join(', ');
}

/**
 * The sheet as CSV: one line per row with the calculated start time, length, whether the item
 * counts in the timing (blank for sections and notes), kind, title,
 * artists (when shown) and the visible department columns. Hidden columns never leave the app.
 * Starts with a byte order mark so spreadsheet apps read umlauts as UTF-8.
 */
export function buildRunOfShowCsv(args: {
  rows: RunOfShowViewRow[];
  columns: RunOfShowColumn[];
  showArtists: boolean;
  labels: RunOfShowExportLabels;
  delimiter: CsvDelimiter;
}): string {
  const { rows, showArtists, labels, delimiter } = args;
  const cols = visibleColumns(args.columns);

  const header = [
    labels.time,
    labels.duration,
    labels.timed,
    labels.kind,
    labels.title,
    ...(showArtists ? [labels.artists] : []),
    ...cols.map((c) => c.label),
  ];

  const lines = rows.map((row) => [
    rowStartLabel(row),
    row.kind === 'item' && row.durationSeconds !== null ? formatDuration(row.durationSeconds) : '',
    row.kind === 'item' ? (row.timed ? labels.yes : labels.no) : '',
    labels.kinds[row.kind],
    row.title,
    ...(showArtists ? [rowArtistNames(row)] : []),
    ...cols.map((c) => row.cells[c.key] ?? ''),
  ]);

  return (
    '﻿' +
    [header, ...lines].map((fields) => fields.map((f) => csvCell(f, delimiter)).join(delimiter) + '\r\n').join('')
  );
}

const MAX_FILE_NAME = 100;

const TRANSLITERATE: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[äöüß]/g, (ch) => TRANSLITERATE[ch])
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "run-of-show-2026-12-15-gala-s2.pdf": safe on every OS, at most 100 characters. */
export function exportFileName(args: {
  stem: string;
  dateIso: string;
  showTitle: string;
  session?: number | null;
  ext: 'csv' | 'pdf';
}): string {
  const suffix = `${args.session ? `-s${args.session}` : ''}.${args.ext}`;
  const head = [slug(args.stem), slug(args.dateIso)].filter(Boolean).join('-');
  const title = slug(args.showTitle);
  const room = MAX_FILE_NAME - head.length - suffix.length - 1;
  const titlePart = title && room > 0 ? `-${title.slice(0, room).replace(/-+$/, '')}` : '';
  return `${head}${titlePart}${suffix}`;
}

/** How long the object URL outlives the click. Revoking it at once can cancel the
 *  download in Safari, so give the browser a moment to start reading it. */
export const DOWNLOAD_URL_REVOKE_MS = 1000;

/** Saves a blob through a temporary link; the object URL is revoked DOWNLOAD_URL_REVOKE_MS after the click. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_REVOKE_MS);
}
