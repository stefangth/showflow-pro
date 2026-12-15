// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderRunOfShowPdf, type RunOfShowPdfInput } from './renderRunOfShowPdf';
import type { RunOfShowViewRow } from '../viewModel';

function item(i: number, over: Partial<RunOfShowViewRow> = {}): RunOfShowViewRow {
  return {
    id: `r${i}`,
    kind: 'item',
    title: `Number ${i}`,
    durationSeconds: 300,
    startClock: '20:00',
    offsetSeconds: i * 300,
    cells: { audio: `Mic ${i}` },
    artists: [{ artistId: 'a', name: 'Ana Lima', stillBooked: true }],
    ...over,
  };
}

function input(rows: RunOfShowViewRow[]): RunOfShowPdfInput {
  return {
    rows,
    columns: [
      { key: 'audio', label: 'Audio', width: 160, visible: true },
      { key: 'secret', label: 'Hidden', width: 160, visible: false },
    ],
    showArtists: true,
    eyebrow: 'Run of show',
    showTitle: 'Gala',
    subtitle: 'Tue, 15/12/2026 · Tempodrom',
    totalLine: 'Total 1:00:00',
    exportedLine: 'Exported 15/12/2026 22:10',
    labels: { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' },
    pageLabel: (page, total) => `Page ${page} of ${total}`,
    emptyLine: 'Nothing is planned yet.',
  };
}

async function pageCount(blob: Blob): Promise<number> {
  const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
  return (text.match(/\/Type\s*\/Page\b/g) ?? []).length;
}

describe('renderRunOfShowPdf', () => {
  it('renders a one page PDF for a short sheet', async () => {
    const blob = await renderRunOfShowPdf(input([item(1), item(2)]));
    const head = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    expect(head).toBe('%PDF-');
    expect(await pageCount(blob)).toBe(1);
  }, 30_000);

  it('flows a long sheet onto more pages', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => item(i));
    expect(await pageCount(await renderRunOfShowPdf(input(rows)))).toBeGreaterThan(2);
  }, 30_000);

  it('renders an empty sheet and a row taller than a page without failing', async () => {
    expect(await pageCount(await renderRunOfShowPdf(input([])))).toBe(1);
    const huge = item(1, { cells: { audio: 'word '.repeat(400) }, title: 'x'.repeat(200) });
    expect(await pageCount(await renderRunOfShowPdf(input([huge])))).toBeGreaterThanOrEqual(1);
  }, 30_000);
});
