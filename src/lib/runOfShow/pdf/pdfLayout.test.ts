import { describe, expect, it } from 'vitest';
import type { RunOfShowColumn } from '@/data/runOfShow';
import { resolveColumns, type BuiltinLabels } from '../columns';
import { layoutPdfColumns, pdfFontSize, PDF_CONTENT_WIDTH, softBreakLongWords } from './pdfLayout';

const LABELS: BuiltinLabels = { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' };

function col(key: string, width: number, visible = true): RunOfShowColumn {
  return { key, label: key.toUpperCase(), width, visible };
}

/** The resolved display columns of a sheet, as every surface gets them. */
function display(
  columns: RunOfShowColumn[],
  opts: { showArtists?: boolean; builtin?: unknown; order?: unknown } = {},
) {
  return resolveColumns(
    { columns, builtin_columns: opts.builtin ?? {}, column_order: opts.order ?? [] },
    LABELS,
    opts.showArtists ?? true,
  );
}

function sum(widths: number[]): number {
  return widths.reduce((a, b) => a + b, 0);
}

describe('layoutPdfColumns', () => {
  it('orders time, length, title, artists, then visible department columns by default', () => {
    const cols = layoutPdfColumns({
      columns: display([col('audio', 160), col('hidden', 160, false), col('light', 160)]),
    });
    expect(cols.map((c) => c.key)).toEqual(['time', 'duration', 'title', 'artists', 'audio', 'light']);
    expect(cols.map((c) => c.label)).toEqual(['Time', 'Length', 'Title', 'Artists', 'AUDIO', 'LIGHT']);
  });

  it('leaves out artists when they are not shown', () => {
    const cols = layoutPdfColumns({ columns: display([], { showArtists: false }) });
    expect(cols.map((c) => c.kind)).toEqual(['time', 'duration', 'title']);
  });

  it('default widths unchanged', () => {
    // The A0 layout: time 42, length 48, the rest shared by title 220, artists 150 and each
    // department column's saved width.
    const cols = layoutPdfColumns({ columns: display([col('audio', 160)]) });
    const remaining = PDF_CONTENT_WIDTH - 42 - 48;
    const total = 220 + 150 + 160;
    expect(cols.map((c) => c.width)).toEqual([
      42,
      48,
      (220 / total) * remaining,
      (150 / total) * remaining,
      (160 / total) * remaining,
    ]);
  });

  it('department column first', () => {
    const cols = layoutPdfColumns({
      columns: display([col('notes', 200), col('audio', 160)], {
        order: ['notes', 'time', 'duration', 'title', 'artists', 'audio'],
        builtin: { title: { label: 'Act', width: 432 }, duration: { label: 'Duration' } },
      }),
    });
    expect(cols.map((c) => c.key)).toEqual(['notes', 'time', 'duration', 'title', 'artists', 'audio']);
    expect(cols.map((c) => c.label)).toEqual(['NOTES', 'Time', 'Duration', 'Act', 'Artists', 'AUDIO']);
    expect(cols[1].width).toBe(42);
    expect(cols[2].width).toBe(48);
    // A wider title weighs more: 220 * 432 / 288 = 330 against notes at 200.
    expect(cols[3].width / cols[0].width).toBeCloseTo(330 / 200, 6);
  });

  it('title hidden', () => {
    const cols = layoutPdfColumns({
      columns: display([col('audio', 160)], { showArtists: false, builtin: { title: { visible: false } } }),
    });
    expect(cols.map((c) => c.kind)).toEqual(['time', 'duration', 'cell']);
    expect(sum(cols.map((c) => c.width))).toBeCloseTo(PDF_CONTENT_WIDTH, 6);
  });

  it('stretches time and length to the page when nothing else is shown', () => {
    const cols = layoutPdfColumns({
      columns: display([], { showArtists: false, builtin: { title: { visible: false } } }),
    });
    expect(cols.map((c) => c.kind)).toEqual(['time', 'duration']);
    expect(sum(cols.map((c) => c.width))).toBeCloseTo(PDF_CONTENT_WIDTH, 6);
    expect(cols[1].width / cols[0].width).toBeCloseTo(48 / 42, 6);
  });

  it('always fills the page width exactly, however many columns there are', () => {
    for (const count of [0, 1, 4, 12]) {
      const columns = Array.from({ length: count }, (_, i) => col(`c${i}`, 480));
      const cols = layoutPdfColumns({ columns: display(columns) });
      expect(sum(cols.map((c) => c.width))).toBeCloseTo(PDF_CONTENT_WIDTH, 6);
      expect(cols.every((c) => c.width > 0)).toBe(true);
    }
  });

  it('shares the flexible width in proportion to the on-screen widths', () => {
    const cols = layoutPdfColumns({
      columns: display([col('narrow', 100), col('wide', 400)], { showArtists: false }),
    });
    const narrow = cols.find((c) => c.key === 'narrow')!;
    const wide = cols.find((c) => c.key === 'wide')!;
    expect(wide.width / narrow.width).toBeCloseTo(4, 6);
  });

  it('clamps out of range saved widths before sharing', () => {
    const cols = layoutPdfColumns({
      columns: display([col('tiny', 1), col('huge', 99999)], { showArtists: false }),
    });
    const tiny = cols.find((c) => c.key === 'tiny')!;
    const huge = cols.find((c) => c.key === 'huge')!;
    expect(huge.width / tiny.width).toBeCloseTo(480 / 80, 6);
  });
});

describe('pdfFontSize', () => {
  it('shrinks as the table gets wider', () => {
    expect(pdfFontSize(5)).toBe(9);
    expect(pdfFontSize(9)).toBe(8);
    expect(pdfFontSize(16)).toBe(7);
  });
});

describe('softBreakLongWords', () => {
  it('leaves normal text alone', () => {
    expect(softBreakLongWords('Mic 1 and 2 on stand')).toBe('Mic 1 and 2 on stand');
  });

  it('adds break chances inside a long unbroken word', () => {
    const out = softBreakLongWords('https://example.com/a/very/long/path', 10);
    expect(out.replace(/\u200B/g, '')).toBe('https://example.com/a/very/long/path');
    expect(out.split('\u200B').every((part) => Array.from(part).length <= 10)).toBe(true);
  });

  it('never splits an emoji', () => {
    const out = softBreakLongWords('🎤'.repeat(15), 4);
    expect(out.split('\u200B').every((part) => /^(🎤)+$/u.test(part))).toBe(true);
  });
});
