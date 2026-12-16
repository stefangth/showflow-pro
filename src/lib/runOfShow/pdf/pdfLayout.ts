import type { RunOfShowColumn } from '@/data/runOfShow';
import { formatDuration } from '../timing';
import { clampColumnWidth, visibleColumns, type RunOfShowViewRow } from '../viewModel';

/** A4 landscape in PDF points, with the margins the run of show PDF uses. */
export const PDF_PAGE = {
  width: 841.89,
  height: 595.28,
  marginX: 28,
  marginTop: 28,
  marginBottom: 44,
} as const;

export const PDF_CONTENT_WIDTH = PDF_PAGE.width - 2 * PDF_PAGE.marginX;

export type PdfColumnKind = 'time' | 'duration' | 'title' | 'artists' | 'cell';

export type PdfColumn = {
  /** The department column key for kind "cell"; the kind itself otherwise. */
  key: string;
  kind: PdfColumnKind;
  label: string;
  /** Width in points. All widths together fill the content width exactly. */
  width: number;
};

const TIME_WIDTH = 42;
const DURATION_WIDTH = 48;
// Share weights next to the department columns' saved pixel widths (80 to 480).
const TITLE_WEIGHT = 220;
const ARTISTS_WEIGHT = 150;

/**
 * Columns for the PDF table, in the editor's order: time, length, title, artists, then the
 * visible department columns. Time and length keep a fixed width; the rest share what is
 * left in proportion to their on-screen widths, so any number of columns fits the page.
 */
export function layoutPdfColumns(args: {
  columns: RunOfShowColumn[];
  showArtists: boolean;
  labels: { time: string; duration: string; title: string; artists: string };
  contentWidth?: number;
}): PdfColumn[] {
  const contentWidth = args.contentWidth ?? PDF_CONTENT_WIDTH;
  const flexible: { key: string; kind: PdfColumnKind; label: string; weight: number }[] = [
    { key: 'title', kind: 'title', label: args.labels.title, weight: TITLE_WEIGHT },
    ...(args.showArtists
      ? [{ key: 'artists', kind: 'artists' as const, label: args.labels.artists, weight: ARTISTS_WEIGHT }]
      : []),
    ...visibleColumns(args.columns).map((c) => ({
      key: c.key,
      kind: 'cell' as const,
      label: c.label,
      weight: clampColumnWidth(c.width),
    })),
  ];
  const remaining = contentWidth - TIME_WIDTH - DURATION_WIDTH;
  const totalWeight = flexible.reduce((sum, c) => sum + c.weight, 0);

  return [
    { key: 'time', kind: 'time', label: args.labels.time, width: TIME_WIDTH },
    { key: 'duration', kind: 'duration', label: args.labels.duration, width: DURATION_WIDTH },
    ...flexible.map((c) => ({
      key: c.key,
      kind: c.kind,
      label: c.label,
      width: (c.weight / totalWeight) * remaining,
    })),
  ];
}

/** Smaller type once many department columns share the page. */
export function pdfFontSize(columnCount: number): number {
  if (columnCount <= 7) return 9;
  if (columnCount <= 10) return 8;
  return 7;
}

const ZERO_WIDTH_SPACE = '\u200B';

/**
 * Lets an unbroken run of text (a URL, a long file name) wrap inside a narrow column:
 * inserts a zero width space every `every` characters of any word longer than that.
 */
export function softBreakLongWords(text: string, every = 20): string {
  return text.replace(/\S+/g, (word) => {
    // Array.from splits by code point, so a break never lands inside an emoji's surrogate pair.
    const chars = Array.from(word);
    if (chars.length <= every) return word;
    const parts: string[] = [];
    for (let i = 0; i < chars.length; i += every) parts.push(chars.slice(i, i + every).join(''));
    return parts.join(ZERO_WIDTH_SPACE);
  });
}

/** The length cell: the length, plus the marker line when the item is left out of timing. */
export function durationCell(
  row: RunOfShowViewRow,
  notTimedLabel: string,
): { text: string; marker: string | null } {
  return {
    text: row.durationSeconds === null ? '' : formatDuration(row.durationSeconds),
    marker: row.kind === 'item' && !row.timed ? notTimedLabel : null,
  };
}
