import { BUILTIN_DEFAULT_WIDTH, type DisplayColumn, type DisplayColumnKind } from '../columns';
import { formatDuration } from '../timing';
import { clampColumnWidth, type RunOfShowViewRow } from '../viewModel';

/** A4 landscape in PDF points, with the margins the run of show PDF uses. */
export const PDF_PAGE = {
  width: 841.89,
  height: 595.28,
  marginX: 28,
  marginTop: 28,
  marginBottom: 44,
} as const;

export const PDF_CONTENT_WIDTH = PDF_PAGE.width - 2 * PDF_PAGE.marginX;

export type PdfColumnKind = DisplayColumnKind;

export type PdfColumn = {
  /** The department column key for kind "cell"; the kind itself otherwise. */
  key: string;
  kind: PdfColumnKind;
  label: string;
  /** Width in points. All widths together fill the content width exactly. */
  width: number;
};

const FIXED_WIDTH: Partial<Record<PdfColumnKind, number>> = { time: 42, duration: 48 };
// Share weights at the default on-screen widths, next to the department columns' saved
// pixel widths (80 to 480). A resized title or artists column scales its weight with it.
const TITLE_WEIGHT = 220;
const ARTISTS_WEIGHT = 150;

function weightOf(c: DisplayColumn): number {
  const width = clampColumnWidth(c.width);
  if (c.kind === 'title') return (TITLE_WEIGHT * width) / BUILTIN_DEFAULT_WIDTH.title;
  if (c.kind === 'artists') return (ARTISTS_WEIGHT * width) / BUILTIN_DEFAULT_WIDTH.artists;
  return width;
}

/**
 * Columns for the PDF table, in the sheet's display order with its labels (pass the resolved,
 * visible columns). Time and length keep a fixed width; the rest share what is left in
 * proportion to their on-screen widths, so any number of columns fits the page. With only
 * time and length shown, those two stretch to the page.
 */
export function layoutPdfColumns(args: { columns: DisplayColumn[]; contentWidth?: number }): PdfColumn[] {
  const contentWidth = args.contentWidth ?? PDF_CONTENT_WIDTH;
  const fixedTotal = args.columns.reduce((sum, c) => sum + (FIXED_WIDTH[c.kind] ?? 0), 0);
  const totalWeight = args.columns.reduce((sum, c) => sum + (FIXED_WIDTH[c.kind] === undefined ? weightOf(c) : 0), 0);
  const remaining = contentWidth - fixedTotal;

  return args.columns.map((c) => {
    const fixed = FIXED_WIDTH[c.kind];
    let width: number;
    if (fixed !== undefined) width = totalWeight > 0 ? fixed : (fixed / fixedTotal) * contentWidth;
    else width = (weightOf(c) / totalWeight) * remaining;
    return { key: c.key, kind: c.kind, label: c.label, width };
  });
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
