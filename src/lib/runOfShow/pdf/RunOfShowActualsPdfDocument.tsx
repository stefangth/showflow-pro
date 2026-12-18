import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { HIRE_ORDER_THEME_DEFAULTS } from '@/lib/hireOrders/pdf/pdfTheme';
import type { ActualRow } from '../actuals';
import { actualsItemCells, type ActualsExportLabels } from '../exportActualsCsv';
import { formatClockIn } from '../../dates';
import { PDF_PAGE, softBreakLongWords } from './pdfLayout';

// The PDF reuses the hire-order PDF palette, the one place raw colours for react-pdf live.
const COLORS = HIRE_ORDER_THEME_DEFAULTS.base.colors;

/** Everything the document prints, already translated and formatted by the caller. */
export type RunOfShowActualsPdfInput = {
  eyebrow: string;
  showTitle: string;
  subtitle: string;
  /** "Started 19:31:05 · Ended 21:47:12 · 2:16:07 · planned 2:15:00". */
  summaryLine: string;
  exportedLine: string;
  rows: ActualRow[];
  zone: string;
  labels: ActualsExportLabels;
  pageLabel: (page: number, total: number) => string;
};

// Widths in points on A4 landscape (the content box is about 760 wide).
const WIDTHS = { title: 250, plannedStart: 80, actualStart: 90, plannedLength: 85, actualLength: 85, difference: 110 };

const styles = StyleSheet.create({
  page: {
    paddingTop: PDF_PAGE.marginTop,
    paddingBottom: PDF_PAGE.marginBottom,
    paddingHorizontal: PDF_PAGE.marginX,
    fontFamily: 'Geist',
    fontSize: 9,
    color: COLORS.text,
  },
  eyebrow: { fontSize: 8, fontWeight: 600, color: COLORS.accent, letterSpacing: 1.2 },
  title: { fontSize: 16, fontWeight: 600, marginTop: 4 },
  subtitle: { fontSize: 10, color: COLORS.muted, marginTop: 3 },
  summary: { fontSize: 10, color: COLORS.muted, marginTop: 2, marginBottom: 12 },
  headerRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.text, paddingBottom: 3 },
  headerCell: { fontWeight: 600, color: COLORS.muted, paddingHorizontal: 3 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: COLORS.line, paddingVertical: 4 },
  cell: { paddingHorizontal: 3 },
  muted: { color: COLORS.muted },
  sectionRow: {
    backgroundColor: COLORS.surface2,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.line,
    paddingVertical: 4,
    paddingHorizontal: 3,
    fontWeight: 600,
  },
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

/** The actual vs plan table as an A4 landscape PDF: title block, summary line, a table with a repeating header. */
export function RunOfShowActualsPdfDocument(input: RunOfShowActualsPdfInput) {
  const { labels } = input;
  const heads: [keyof typeof WIDTHS, string, boolean][] = [
    ['title', labels.title, false],
    ['plannedStart', labels.plannedStart, true],
    ['actualStart', labels.actualStart, true],
    ['plannedLength', labels.plannedLength, true],
    ['actualLength', labels.actualLength, true],
    ['difference', labels.difference, false],
  ];
  return (
    <Document title={`${input.eyebrow}: ${input.showTitle}`} creator="Showflow Pro" producer="Showflow Pro">
      <Page size="A4" orientation="landscape" style={styles.page}>
        <Text style={styles.eyebrow}>{input.eyebrow.toLocaleUpperCase()}</Text>
        <Text style={styles.title}>{softBreakLongWords(input.showTitle, 40)}</Text>
        <Text style={styles.subtitle}>{input.subtitle}</Text>
        <Text style={styles.summary}>{input.summaryLine}</Text>

        <View style={styles.headerRow} fixed>
          {heads.map(([key, label, right]) => (
            <Text key={key} style={[styles.headerCell, { width: WIDTHS[key], textAlign: right ? 'right' : 'left' }]}>
              {softBreakLongWords(label)}
            </Text>
          ))}
        </View>
        {input.rows.map((row) => {
          if (row.kind === 'section') {
            return (
              <Text key={row.key} style={styles.sectionRow} minPresenceAhead={24}>
                {softBreakLongWords(row.title, 40)}
              </Text>
            );
          }
          const c = actualsItemCells(row, input.zone, labels, formatClockIn);
          const cells: [keyof typeof WIDTHS, string, boolean][] = [
            ['title', c.title, false],
            ['plannedStart', c.plannedStart, true],
            ['actualStart', c.actualStart, true],
            ['plannedLength', c.plannedLength, true],
            ['actualLength', c.actualLength, true],
            ['difference', c.difference, false],
          ];
          return (
            <View key={row.key} style={styles.row} wrap={false}>
              {cells.map(([key, text, right]) => (
                <Text
                  key={key}
                  style={[
                    styles.cell,
                    { width: WIDTHS[key], textAlign: right ? 'right' : 'left' },
                    key === 'title' ? { fontWeight: 500 } : styles.muted,
                  ]}
                >
                  {softBreakLongWords(text, 40)}
                </Text>
              ))}
            </View>
          );
        })}

        <View style={styles.footer} fixed>
          <Text>{input.exportedLine}</Text>
          <Text render={({ pageNumber, totalPages }) => input.pageLabel(pageNumber, totalPages)} />
        </View>
      </Page>
    </Document>
  );
}
