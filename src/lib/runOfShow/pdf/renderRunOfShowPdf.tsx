// Loaded with a dynamic import from the export menu, so @react-pdf/renderer and the
// embedded Geist fonts are only fetched when someone actually exports a PDF.
import { pdf } from '@react-pdf/renderer';
import { registerFonts } from '@/lib/hireOrders/pdf/pdfDeps';
import { RunOfShowPdfDocument, type RunOfShowPdfInput } from './RunOfShowPdfDocument';

export type { RunOfShowPdfInput };

/** Renders the run of show PDF in the browser. Uses the embedded Geist fonts, so it needs no network. */
export async function renderRunOfShowPdf(input: RunOfShowPdfInput): Promise<Blob> {
  await registerFonts([]);
  return pdf(<RunOfShowPdfDocument {...input} />).toBlob();
}
