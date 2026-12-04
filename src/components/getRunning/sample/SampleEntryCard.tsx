import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { useAuth } from "@/features/auth/AuthContext";
import { useOpenSample, useSampleAvailable } from "@/hooks/useSample";
import { isSampleOrg } from "@/lib/sample";

/**
 * "See a finished example": the way into the shared read-only sample workspace for this
 * workspace type. Shown to admins and producers outside a sample org, whatever state the
 * board is in.
 */
export function SampleEntryCard(): JSX.Element | null {
  const { t } = useTranslation("sample");
  const { currentOrg, hasRole } = useAuth();
  const open = useOpenSample();
  const eligible = !!currentOrg && !isSampleOrg(currentOrg) && (hasRole("admin") || hasRole("producer"));
  const available = useSampleAvailable(eligible);

  if (!eligible) return null;
  // Hidden while loading and when no sample exists yet (before the first reseed), so it never leads to an error.
  if (available.data !== true) return null;

  return (
    <div
      data-testid="sample-entry-card"
      className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-card p-4"
    >
      <div className="min-w-0 flex-1">
        <Eyebrow>{t("card.eyebrow")}</Eyebrow>
        <h2 className="mt-1 text-title-sm font-semibold tracking-tight text-foreground">{t("card.title")}</h2>
        <p className="mt-1 text-control text-muted-foreground">{t("card.body")}</p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={open.isPending}
        onClick={() => open.mutate(undefined, { onError: () => toast.error(t("card.error")) })}
      >
        {open.isPending ? t("card.opening") : t("card.button")}
      </Button>
    </div>
  );
}
