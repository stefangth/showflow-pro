import { describe, expect, it } from 'vitest';
import type { RunOfShowColumn } from '@/data/runOfShow';
import { layoutPdfColumns, pdfFontSize, PDF_CONTENT_WIDTH, softBreakLongWords } from './pdfLayout';

const labels = { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' };

function col(key: string, width: number, visible = true): RunOfShowColumn {
  return { key, label: key.toUpperCase(), width, visible };
}

function sum(widths: number[]): number {
  return widths.reduce((a, b) => a + b, 0);
}

describe('layoutPdfColumns', () => {
  it('orders time, length, title, artists, then visible department columns', () => {
    const cols = layoutPdfColumns({
      columns: [col('audio', 160), col('hidden', 160, false), col('light', 160)],
      showArtists: true,
      labels,
    });
    expect(cols.map((c) => c.key)).toEqual(['time', 'duration', 'title', 'artists', 'audio', 'light']);
    expect(cols.map((c) => c.label)).toEqual(['Time', 'Length', 'Title', 'Artists', 'AUDIO', 'LIGHT']);
  });

  it('leaves out artists when they are not shown', () => {
    const cols = layoutPdfColumns({ columns: [], showArtists: false, labels });
    expect(cols.map((c) => c.kind)).toEqual(['time', 'duration', 'title']);
  });

  it('always fills the page width exactly, however many columns there are', () => {
    for (const count of [0, 1, 4, 12]) {
      const columns = Array.from({ length: count }, (_, i) => col(`c${i}`, 480));
      const cols = layoutPdfColumns({ columns, showArtists: true, labels });
      expect(sum(cols.map((c) => c.width))).toBeCloseTo(PDF_CONTENT_WIDTH, 6);
      expect(cols.every((c) => c.width > 0)).toBe(true);
    }
  });

  it('shares the flexible width in proportion to the on-screen widths', () => {
    const cols = layoutPdfColumns({
      columns: [col('narrow', 100), col('wide', 400)],
      showArtists: false,
      labels,
    });
    const narrow = cols.find((c) => c.key === 'narrow')!;
    const wide = cols.find((c) => c.key === 'wide')!;
    expect(wide.width / narrow.width).toBeCloseTo(4, 6);
  });

  it('clamps out of range saved widths before sharing', () => {
    const cols = layoutPdfColumns({
      columns: [col('tiny', 1), col('huge', 99999)],
      showArtists: false,
      labels,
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
