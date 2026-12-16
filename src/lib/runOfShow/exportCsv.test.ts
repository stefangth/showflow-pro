import { describe, expect, it, vi } from 'vitest';
import type { RunOfShowColumn } from '@/data/runOfShow';
import type { RunOfShowViewRow } from './viewModel';
import { resolveColumns, type BuiltinLabels } from './columns';
import { buildRunOfShowCsv, csvCell, csvDelimiterFor, DOWNLOAD_URL_REVOKE_MS, downloadBlob, exportFileName, type RunOfShowExportLabels } from './exportCsv';

const labels: RunOfShowExportLabels = {
  timed: 'Timed',
  yes: 'yes',
  no: 'no',
  kind: 'Type',
  kinds: { item: 'Item', section: 'Section', note: 'Note' },
};

const LABELS: BuiltinLabels = { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' };

function row(over: Partial<RunOfShowViewRow>): RunOfShowViewRow {
  return {
    id: 'r',
    kind: 'item',
    title: 'Opening',
    durationSeconds: 300,
    startClock: '20:00',
    offsetSeconds: 0,
    timed: true,
    cells: {},
    artists: [],
    ...over,
  };
}

const departments: RunOfShowColumn[] = [
  { key: 'audio', label: 'Audio', width: 160, visible: true },
  { key: 'secret', label: 'Hidden', width: 160, visible: false },
  { key: 'light', label: 'Light', width: 160, visible: true },
];

/** The resolved display columns of a sheet, as the export menu gets them. */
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

const columns = display(departments);

describe('csvCell', () => {
  it('leaves plain text alone', () => {
    expect(csvCell('Opening', ',')).toBe('Opening');
  });

  it('quotes text with the delimiter, quotes or line breaks and doubles inner quotes', () => {
    expect(csvCell('a,b', ',')).toBe('"a,b"');
    expect(csvCell('a;b', ';')).toBe('"a;b"');
    expect(csvCell('a;b', ',')).toBe('a;b');
    expect(csvCell('say "hi"', ',')).toBe('"say ""hi"""');
    expect(csvCell('line 1\nline 2', ',')).toBe('"line 1\nline 2"');
    expect(csvCell('cr\rhere', ',')).toBe('"cr\rhere"');
  });

  it('defuses spreadsheet formulas typed into a cell', () => {
    expect(csvCell('=HYPERLINK("http://x")', ',')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+49 30 1234', ',')).toBe("'+49 30 1234");
    expect(csvCell('-1', ',')).toBe("'-1");
    expect(csvCell('@SUM(A1)', ',')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd', ',')).toBe("'\tcmd");
    expect(csvCell('  =1+1', ',')).toBe("'  =1+1");
    expect(csvCell('\n=1+1', ',')).toBe('"\'\n=1+1"');
  });
});

describe('csvDelimiterFor', () => {
  it('uses a semicolon for German, where spreadsheets expect it, and a comma otherwise', () => {
    expect(csvDelimiterFor('de')).toBe(';');
    expect(csvDelimiterFor('en')).toBe(',');
  });
});

describe('buildRunOfShowCsv', () => {
  it('starts with a byte order mark and a header of Kind, then the columns with Timed after Length', () => {
    const csv = buildRunOfShowCsv({ rows: [], columns, labels, delimiter: ',' });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1)).toBe('Type,Time,Length,Timed,Title,Artists,Audio,Light\r\n');
  });

  it('leaves out the artists column when artists are not shown', () => {
    const csv = buildRunOfShowCsv({ rows: [], columns: display(departments, { showArtists: false }), labels, delimiter: ',' });
    expect(csv.slice(1)).toBe('Type,Time,Length,Timed,Title,Audio,Light\r\n');
  });

  it('order and labels follow the sheet', () => {
    const cols = display(departments, {
      order: ['light', 'title', 'time', 'duration', 'artists', 'audio'],
      builtin: { title: { label: 'Act' }, duration: { label: 'Duration' }, artists: { label: 'Performers' } },
    });
    const rows = [
      row({ title: 'Welcome', cells: { audio: 'Mic 1', light: 'Spot' }, artists: [{ artistId: '1', name: 'Ana', stillBooked: true }] }),
    ];
    const lines = buildRunOfShowCsv({ rows, columns: cols, labels, delimiter: ',' }).slice(1).split('\r\n');
    expect(lines[0]).toBe('Type,Light,Act,Time,Duration,Timed,Performers,Audio');
    expect(lines[1]).toBe('Item,Spot,Welcome,20:00,5:00,yes,Ana,Mic 1');
  });

  it('with Title hidden a section or note keeps its text in the first column', () => {
    const cols = display([], { showArtists: false, builtin: { title: { visible: false } } });
    const rows = [row({ kind: 'section', title: 'Act one', durationSeconds: null }), row({ title: 'Opening' })];
    const lines = buildRunOfShowCsv({ rows, columns: cols, labels, delimiter: ',' }).slice(1).split('\r\n');
    expect(lines[0]).toBe('Type,Time,Length,Timed');
    expect(lines[1]).toBe('Section,Act one,,');
    expect(lines[2]).toBe('Item,20:00,5:00,yes');
  });

  it('Timed left out with Length hidden', () => {
    const cols = display([], { showArtists: false, builtin: { duration: { visible: false } } });
    const rows = [row({ title: 'Walk in', timed: false })];
    const lines = buildRunOfShowCsv({ rows, columns: cols, labels, delimiter: ',' }).slice(1).split('\r\n');
    expect(lines[0]).toBe('Type,Time,Title');
    expect(lines[1]).toBe('Item,20:00,Walk in');
  });

  it('writes one line per row with the calculated start, length, kind and cells of visible columns only', () => {
    const rows = [
      row({ id: 'a', title: 'Welcome', cells: { audio: 'Mic 1', secret: 'never', light: 'Spot' }, artists: [
        { artistId: '1', name: 'Ana', stillBooked: true },
        { artistId: '2', name: 'Ben', stillBooked: false },
      ] }),
      row({ id: 'b', kind: 'section', title: 'Act 1', durationSeconds: null, startClock: '20:05', offsetSeconds: 300 }),
      row({ id: 'c', kind: 'note', title: 'Doors close', durationSeconds: null, startClock: '20:05', offsetSeconds: 300 }),
      row({ id: 'd', title: 'Long set', durationSeconds: 3725, startClock: '20:05', offsetSeconds: 300 }),
    ];
    const lines = buildRunOfShowCsv({ rows, columns, labels, delimiter: ',' })
      .slice(1)
      .split('\r\n');
    expect(lines).toEqual([
      'Type,Time,Length,Timed,Title,Artists,Audio,Light',
      'Item,20:00,5:00,yes,Welcome,"Ana, Ben",Mic 1,Spot',
      'Section,20:05,,,Act 1,,,',
      'Note,20:05,,,Doors close,,,',
      'Item,20:05,1:02:05,yes,Long set,,,',
      '',
    ]);
    expect(lines.join('\n')).not.toContain('never');
  });

  it('uses offsets from the start when the sheet has no session time', () => {
    const rows = [
      row({ id: 'a', startClock: null, offsetSeconds: 0 }),
      row({ id: 'b', startClock: null, offsetSeconds: 300 }),
    ];
    const lines = buildRunOfShowCsv({ rows, columns: display([], { showArtists: false }), labels, delimiter: ';' })
      .slice(1)
      .split('\r\n');
    expect(lines[1]).toBe('Item;0:00;5:00;yes;Opening');
    expect(lines[2]).toBe('Item;5:00;5:00;yes;Opening');
  });

  it('marks an item left out of timing with the translated no', () => {
    const rows = [row({ id: 'a', title: 'Walk in', durationSeconds: 1800, timed: false })];
    const lines = buildRunOfShowCsv({
      rows,
      columns: display([], { showArtists: false }),
      labels: { ...labels, timed: 'Gezählt', yes: 'ja', no: 'nein' },
      delimiter: ';',
    })
      .slice(1)
      .split('\r\n');
    expect(lines[0]).toBe('Type;Time;Length;Gezählt;Title');
    expect(lines[1]).toBe('Item;20:00;30:00;nein;Walk in');
  });

  it('skips artist links whose name is unknown', () => {
    const rows = [row({ artists: [{ artistId: '1', name: '', stillBooked: true }] })];
    const lines = buildRunOfShowCsv({ rows, columns: display([]), labels, delimiter: ',' })
      .slice(1)
      .split('\r\n');
    expect(lines[1]).toBe('Item,20:00,5:00,yes,Opening,');
  });
});

describe('exportFileName', () => {
  it('builds a safe file name from the stem, date and show title', () => {
    expect(exportFileName({ stem: 'Run of show', dateIso: '2026-12-15', showTitle: 'Die Großen Tänze: Berlin!', ext: 'csv' }))
      .toBe('run-of-show-2026-12-15-die-grossen-taenze-berlin.csv');
  });

  it('adds the session when the date has more than one', () => {
    expect(exportFileName({ stem: 'Ablaufplan', dateIso: '2026-12-15', showTitle: 'Gala', session: 2, ext: 'pdf' }))
      .toBe('ablaufplan-2026-12-15-gala-s2.pdf');
  });

  it('falls back when the title has nothing usable and caps the length', () => {
    expect(exportFileName({ stem: 'Run of show', dateIso: '2026-12-15', showTitle: '***', ext: 'csv' }))
      .toBe('run-of-show-2026-12-15.csv');
    const long = exportFileName({ stem: 'Run of show', dateIso: '2026-12-15', showTitle: 'x'.repeat(300), ext: 'csv' });
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith('.csv')).toBe(true);
  });
});

describe("downloadBlob", () => {
  it("keeps the object URL alive long enough for Safari to start the download", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:test");
    const revoke = vi.fn();
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      downloadBlob(new Blob(["x"]), "a.csv");
      expect(click).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(500);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(DOWNLOAD_URL_REVOKE_MS);
      expect(revoke).toHaveBeenCalledWith("blob:test");
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      click.mockRestore();
      vi.useRealTimers();
    }
  });
});
