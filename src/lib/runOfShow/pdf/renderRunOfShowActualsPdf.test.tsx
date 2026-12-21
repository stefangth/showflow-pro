// @vitest-environment node
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { ActualRow } from '../actuals';
import { RunOfShowActualsPdfDocument } from './RunOfShowActualsPdfDocument';
import { renderRunOfShowActualsPdf, type RunOfShowActualsPdfInput } from './renderRunOfShowActualsPdf';

const T0 = Date.parse('2026-12-19T18:30:00Z');
const rows: ActualRow[] = [
  { kind: 'section', key: 's', title: 'Act one' },
  {
    kind: 'item', key: 'a', title: 'Walk in music', removed: false, played: true, skipped: false, plannedStartMs: T0,
    actualStartMs: T0 + 65_000, plannedSeconds: 900, actualSeconds: 940, diffSeconds: 40, tone: 'waiting',
    earlyShare: 0, lateShare: 0.5,
  },
];

const input: RunOfShowActualsPdfInput = {
  eyebrow: 'Run of show',
  showTitle: 'Gala',
  subtitle: 'Sat, 19/12/2026 · Tempodrom',
  summaryLine: 'Started 19:31:05 · Ended 21:47:12 · 2:16:07 · planned 2:15:00',
  exportedLine: 'Exported 19/12/2026 22:10',
  rows,
  zone: 'Europe/Berlin',
  pageLabel: (page, total) => `Page ${page} of ${total}`,
  labels: {
    kind: 'Kind', kinds: { item: 'Item', section: 'Section' }, title: 'Title', plannedStart: 'Planned start',
    actualStart: 'Actual start', plannedLength: 'Planned length', actualLength: 'Actual length',
    difference: 'Difference', early: 'early', onTime: 'On time', notPlayed: 'Not played', removed: 'Removed',
  },
};

function texts(node: ReactNode, out: string[] = []): string[] {
  if (typeof node === 'string' || typeof node === 'number') out.push(String(node));
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else if (isValidElement(node)) {
    const el = node as { type: unknown; props: { children?: ReactNode } };
    // Function components (the document itself) are expanded by calling them.
    if (typeof el.type === 'function') texts((el.type as (p: unknown) => ReactNode)(el.props), out);
    else texts(el.props.children, out);
  }
  return out;
}

describe('renderRunOfShowActualsPdf', () => {
  it('renders a PDF blob', async () => {
    const blob = await renderRunOfShowActualsPdf(input);
    expect(blob.type).toBe('application/pdf');
    const head = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    expect(head).toBe('%PDF-');
  }, 30_000);

  it('prints the summary line and the table cells', () => {
    const all = texts(RunOfShowActualsPdfDocument(input));
    expect(all).toContain('Started 19:31:05 · Ended 21:47:12 · 2:16:07 · planned 2:15:00');
    expect(all.join('|')).toContain('19:31:05');
    expect(all).toContain('+0:40');
  });
});
