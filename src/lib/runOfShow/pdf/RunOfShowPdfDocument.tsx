import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { HIRE_ORDER_THEME_DEFAULTS } from '@/lib/hireOrders/pdf/pdfTheme';
import { formatDuration } from '../timing';
import { rowArtistNames } from '../exportCsv';
import { formatWallClock } from '../../dates';
import type { DisplayColumn } from '../columns';
import { notTimedHostKey, type RunOfShowViewRow } from '../viewModel';
import { durationCell, layoutPdfColumns, pdfFontSize, PDF_PAGE, softBreakLongWords, type PdfColumn } from './pdfLayout';

// The PDF reuses the hire-order PDF palette, the one place raw colours for react-pdf live.
const COLORS = HIRE_ORDER_THEME_DEFAULTS.base.colors;

/** Everything the document prints, already translated and formatted by the caller. */
export type RunOfShowPdfInput = {
  rows: RunOfShowViewRow[];
  /** The resolved, visible columns in display order, with their labels (resolveColumns). */
  columns: DisplayColumn[];
  /** "Run of show" / "Ablaufplan". */
  eyebrow: string;
  showTitle: string;
  /** Date, venue and session or timing note, already joined for the subtitle line. */
  subtitle: string;
  /** "Total 1:45:00 · 5:00 over plan". */
  totalLine: string;
  /** "Exported 15/12/2026 22:10". */
  exportedLine: string;
  /** Builds "Page 1 of 3". */
  pageLabel: (page: number, total: number) => string;
  /** Shown instead of the table when the sheet has no rows. */
  emptyLine: string;
  /** "Not timed": printed under the length of an item left out of timing. */
  notTimedLabel: string;
};

function buildStyles(fontSize: number) {
  return StyleSheet.create({
    page: {
      paddingTop: PDF_PAGE.marginTop,
      paddingBottom: PDF_PAGE.marginBottom,
      paddingHorizontal: PDF_PAGE.marginX,
      fontFamily: 'Geist',
      fontSize,
      color: COLORS.text,
    },
    eyebrow: { fontSize: 8, fontWeight: 600, color: COLORS.accent, letterSpacing: 1.2 },
    title: { fontSize: 16, fontWeight: 600, marginTop: 4 },
    subtitle: { fontSize: 10, color: COLORS.muted, marginTop: 3 },
    total: { fontSize: 10, color: COLORS.muted, marginTop: 2, marginBottom: 12 },
    headerRow: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: COLORS.text,
      paddingBottom: 3,
    },
    headerCell: { fontWeight: 600, color: COLORS.muted, paddingHorizontal: 3 },
    row: {
      flexDirection: 'row',
      borderBottomWidth: 0.5,
      borderBottomColor: COLORS.line,
      paddingVertical: 4,
    },
    cell: { paddingHorizontal: 3 },
    untimedLength: { color: COLORS.faint, textDecoration: 'line-through' },
    untimedClock: { color: COLORS.faint },
    marker: { fontSize: 7, fontWeight: 600, color: COLORS.muted, marginTop: 1 },
    sectionRow: {
      backgroundColor: COLORS.surface2,
      borderBottomWidth: 0.5,
      borderBottomColor: COLORS.line,
      paddingVertical: 4,
      paddingHorizontal: 3,
      fontWeight: 600,
    },
    noteRow: {
      borderBottomWidth: 0.5,
      borderBottomColor: COLORS.line,
      paddingVertical: 4,
      paddingHorizontal: 3,
      color: COLORS.muted,
    },
    empty: { color: COLORS.muted, marginTop: 8 },
    footer: {
      position: 'absolute',
      left: PDF_PAGE.marginX,
      right: PDF_PAGE.marginX,
      bottom: 20,
      flexDirection: 'row',
      justifyContent: 'space-between',
      fontSize: 8,
      color: COLORS.faint,
    },
  });
}

type Styles = ReturnType<typeof buildStyles>;

// A row holding this much text may be taller than a page, so it must be allowed to split.
const KEEP_TOGETHER_CHARS = 600;

function cellText(row: RunOfShowViewRow, col: PdfColumn): string {
  switch (col.kind) {
    case 'time':
      // Your own download, so clock times are in your format (the CSV keeps 24 hour
      // values, which spreadsheets read back reliably).
      return row.startClock !== null ? formatWallClock(row.startClock) : formatDuration(row.offsetSeconds);
    case 'duration':
      return row.durationSeconds === null ? '' : formatDuration(row.durationSeconds);
    case 'title':
      return row.title;
    case 'artists':
      return rowArtistNames(row);
    case 'cell':
      return row.cells[col.key] ?? '';
  }
}

function ItemRow({
  row,
  columns,
  styles,
  notTimedLabel,
}: {
  row: RunOfShowViewRow;
  columns: PdfColumn[];
  styles: Styles;
  notTimedLabel: string;
}) {
  const texts = columns.map((c) => cellText(row, c));
  const length = texts.reduce((n, s) => n + s.length, 0);
  const untimed = !row.timed;
  // Under the length, as in A0; another column takes the marker when Length is hidden.
  const markerKey = untimed ? notTimedHostKey(columns) : null;
  return (
    <View style={styles.row} wrap={length > KEEP_TOGETHER_CHARS}>
      {columns.map((c, i) => {
        if (c.kind === 'duration') {
          const cell = durationCell(row, notTimedLabel);
          return (
            <View key={c.key} style={[styles.cell, { width: c.width }]}>
              <Text style={untimed ? styles.untimedLength : {}}>{cell.text}</Text>
              {cell.marker && <Text style={styles.marker}>{cell.marker}</Text>}
            </View>
          );
        }
        const textStyle = [
          c.kind === 'title' ? { fontWeight: 500 } : {},
          c.kind === 'time' && untimed ? styles.untimedClock : {},
        ];
        if (c.key === markerKey) {
          return (
            <View key={c.key} style={[styles.cell, { width: c.width }]}>
              <Text style={textStyle}>{softBreakLongWords(texts[i])}</Text>
              <Text style={styles.marker}>{notTimedLabel}</Text>
            </View>
          );
        }
        return (
          <Text key={c.key} style={[styles.cell, { width: c.width }, ...textStyle]}>
            {softBreakLongWords(texts[i])}
          </Text>
        );
      })}
    </View>
  );
}

/**
 * The run of show as an A4 landscape PDF: title block, a table whose header repeats on every
 * page, page numbers. Sections and notes print as full-width bands whatever columns are shown.
 */
export function RunOfShowPdfDocument(input: RunOfShowPdfInput) {
  const columns = layoutPdfColumns({ columns: input.columns });
  const styles = buildStyles(pdfFontSize(columns.length));

  return (
    <Document title={`${input.eyebrow}: ${input.showTitle}`} creator="Showflow Pro" producer="Showflow Pro">
      <Page size="A4" orientation="landscape" style={styles.page}>
        <Text style={styles.eyebrow}>{input.eyebrow.toLocaleUpperCase()}</Text>
        <Text style={styles.title}>{softBreakLongWords(input.showTitle, 40)}</Text>
        <Text style={styles.subtitle}>{input.subtitle}</Text>
        <Text style={styles.total}>{input.totalLine}</Text>

        {input.rows.length === 0 ? (
          <Text style={styles.empty}>{input.emptyLine}</Text>
        ) : (
          <>
            <View style={styles.headerRow} fixed>
              {columns.map((c) => (
                <Text key={c.key} style={[styles.headerCell, { width: c.width }]}>
                  {softBreakLongWords(c.label)}
                </Text>
              ))}
            </View>
            {input.rows.map((row) => {
              if (row.kind === 'section') {
                return (
                  <Text key={row.id} style={styles.sectionRow} minPresenceAhead={24}>
                    {softBreakLongWords(row.title, 40)}
                  </Text>
                );
              }
              if (row.kind === 'note') {
                return (
                  <Text key={row.id} style={styles.noteRow}>
                    {softBreakLongWords(row.title, 40)}
                  </Text>
                );
              }
              return (
                <ItemRow
                  key={row.id}
                  row={row}
                  columns={columns}
                  styles={styles}
                  notTimedLabel={input.notTimedLabel}
                />
              );
            })}
          </>
        )}

        <View style={styles.footer} fixed>
          <Text>{input.exportedLine}</Text>
          <Text render={({ pageNumber, totalPages }) => input.pageLabel(pageNumber, totalPages)} />
        </View>
      </Page>
    </Document>
  );
}
