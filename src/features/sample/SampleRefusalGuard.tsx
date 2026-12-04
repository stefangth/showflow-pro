import { useEffect } from "react";
import { toast, useSonner } from "sonner";
import { isSampleRefusalText } from "@/features/sample/sampleToastGuard";

/** Mount next to the sonner Toaster. Drops any toast whose text is a raw sample refusal the
 *  moment it appears, so the calm refusal toast is the only one a visitor sees. */
export function SampleRefusalGuard() {
  const { toasts } = useSonner();
  useEffect(() => {
    for (const t of toasts) {
      if (isSampleRefusalText(t.title, t.description)) toast.dismiss(t.id);
    }
  }, [toasts]);
  return null;
}
