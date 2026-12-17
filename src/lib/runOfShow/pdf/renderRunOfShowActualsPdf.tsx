// Loaded with a dynamic import from the export menu, so @react-pdf/renderer and the
// embedded Geist fonts are only fetched when someone actually exports a PDF.
import { pdf } from '@react-pdf/renderer';
import { registerFonts } from '@/lib/hireOrders/pdf/pdfDeps';
import { RunOfShowActualsPdfDocument, type RunOfShowActualsPdfInput } from './RunOfShowActualsPdfDocument';

export type { RunOfShowActualsPdfInput };

/** Renders the actual vs plan PDF in the browser. Uses the embedded Geist fonts, so it needs no network. */
export async function renderRunOfShowActualsPdf(input: RunOfShowActualsPdfInput): Promise<Blob> {
  await registerFonts([]);
  return pdf(<RunOfShowActualsPdfDocument {...input} />).toBlob();
}
