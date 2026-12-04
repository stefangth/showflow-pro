import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/config/app.config";
import { useOpenSample } from "@/hooks/useSample";
import { realOrgs, SAMPLE_RETURN_KEY } from "@/lib/sample";

/** Shown in the banner slot when the visitor's seat in the sample is gone. */
export function SampleLeftState() {
  const { t } = useTranslation("sample");
  const open = useOpenSample();
  const { orgs } = useAuth();
  // Reopen from the org the visitor came from, else their first real one. Never the sample.
  const real = realOrgs(orgs);
  const stored = localStorage.getItem(SAMPLE_RETURN_KEY);
  const from = (stored && real.find((o) => o.id === stored)?.id) ?? real[0]?.id;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-well-tint border-b-[0.5px] border-border text-body">
      <span className="text-foreground">{t("left")}</span>
      {from ? (
        <Button size="sm" variant="secondary" disabled={open.isPending} onClick={() => open.mutate(from, { onError: () => toast.error(t("reopenError")) })}>
          {t("openAgain")}
        </Button>
      ) : (
        <Button size="sm" variant="secondary" asChild>
          <Link to={ROUTES.GET_RUNNING}>{t("backToGetRunning")}</Link>
        </Button>
      )}
    </div>
  );
}
