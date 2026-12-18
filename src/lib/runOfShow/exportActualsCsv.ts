import { clockIn } from '../timeZones';
import { formatDiff, type ActualRow } from './actuals';
import { csvCell, type CsvDelimiter } from './exportCsv';
import { formatDuration } from './timing';

/** Translated labels for the actual-times export, passed in so this module stays free of i18n. */
export type ActualsExportLabels = {
  kind: string;
  kinds: { item: string; section: string };
  title: string;
  plannedStart: string;
  actualStart: string;
  plannedLength: string;
  actualLength: string;
  difference: string;
  /** The word after the duration: "0:15 early". */
  early: string;
  onTime: string;
  notPlayed: string;
  removed: string;
};

type ItemRow = Extract<ActualRow, { kind: 'item' }>;

/** The six printed cells of an item row, as on screen: planned HH:MM, actual HH:MM:SS, signed difference. */
export function actualsItemCells(
  row: ItemRow,
  zone: string,
  labels: ActualsExportLabels,
  /** How a clock time is written. The CSV keeps the 24 hour `clockIn`; the PDF passes the reader's clock. */
  clock: (zone: string, at: Date, seconds?: boolean) => string = clockIn,
): { title: string; plannedStart: string; actualStart: string; plannedLength: string; actualLength: string; difference: string } {
  let difference = labels.notPlayed;
  if (row.diffSeconds !== null) {
    const { sign, text } = formatDiff(row.diffSeconds);
    difference = sign === 'on' ? labels.onTime : sign === 'late' ? `+${text}` : `${text} ${labels.early}`;
  }
  return {
    title: row.removed ? `${row.title} (${labels.removed})` : row.title,
    plannedStart: row.plannedStartMs === null ? '' : clock(zone, new Date(row.plannedStartMs)),
    actualStart: row.actualStartMs === null ? '' : clock(zone, new Date(row.actualStartMs), true),
    plannedLength: formatDuration(row.plannedSeconds),
    actualLength: row.actualSeconds === null ? '' : formatDuration(row.actualSeconds),
    difference,
  };
}

/**
 * The actual vs plan table as CSV, as on screen: sections carry only a kind and a title.
 * Starts with a byte order mark so spreadsheet apps read umlauts as UTF-8.
 */
export function buildActualsCsv(a: {
  rows: ActualRow[];
  zone: string;
  labels: ActualsExportLabels;
  delimiter: CsvDelimiter;
}): string {
  const { rows, zone, labels, delimiter } = a;
  const header = [
    labels.kind,
    labels.title,
    labels.plannedStart,
    labels.actualStart,
    labels.plannedLength,
    labels.actualLength,
    labels.difference,
  ];
  const lines = rows.map((row) => {
    // Only the title is free text typed by editors, so only it is formula-defused; the rest is
    // generated here ("+0:40" must stay as is, a defused sign would break the column).
    if (row.kind === 'section') return [labels.kinds.section, csvCell(row.title, delimiter)];
    const c = actualsItemCells(row, zone, labels);
    return [
      labels.kinds.item,
      csvCell(c.title, delimiter),
      c.plannedStart,
      c.actualStart,
      c.plannedLength,
      c.actualLength,
      c.difference,
    ];
  });
  return '\uFEFF' + [header, ...lines].map((fields) => fields.join(delimiter) + '\r\n').join('');
}
