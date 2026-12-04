import { hasResponseContext } from "@/lib/edgeErrors";
import { isSampleReadOnlyError, isSampleReadOnlyErrorAsync } from "@/lib/sample";

export const SAMPLE_REFUSAL_TOAST_ID = "sample-read-only";

export interface SampleRefusalApi {
  dismissAll: () => void;
  show: (message: string, id: string) => void;
}

// Long enough for a caller's own onError/catch toast to land first (react-query settles a
// mutation across several ticks), so the dismissal below always sweeps it away.
const SETTLE_MS = 150;

function schedule(api: SampleRefusalApi, message: string): void {
  // Deferred so component-level onError toasts fire first and are then cleared:
  // the visitor sees exactly one calm toast.
  setTimeout(() => {
    api.dismissAll();
    api.show(message, SAMPLE_REFUSAL_TOAST_ID);
  }, SETTLE_MS);
}

/** Turns a refused write into one calm toast. Returns false for any other error. */
export function handleSampleRefusal(err: unknown, api: SampleRefusalApi, message: string): boolean {
  if (!isSampleReadOnlyError(err)) return false;
  schedule(api, message);
  return true;
}

/** As handleSampleRefusal, and also reads the body of an edge-function error. Never rejects. */
export async function routeSampleRefusal(err: unknown, api: SampleRefusalApi, message: string): Promise<void> {
  try {
    if (handleSampleRefusal(err, api, message)) return;
    if (hasResponseContext(err) && (await isSampleReadOnlyErrorAsync(err))) schedule(api, message);
  } catch {
    // An unreadable body is just a normal error: the caller's own handling stands.
  }
}
