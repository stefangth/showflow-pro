import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/config/app.config";
import { useOpenSample } from "@/hooks/useSample";
import { SAMPLE_RETURN_KEY } from "@/lib/sample";

/** Shown in the banner slot when the visitor's seat in the sample is gone. */
export function SampleLeftState() {
  const { t } = useTranslation("sample");
  const open = useOpenSample();
  // Reopening needs the org the visitor came from; without it, send them back to Get running.
  const canReopen = !!localStorage.getItem(SAMPLE_RETURN_KEY);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-well-tint border-b-[0.5px] border-border text-body">
      <span className="text-foreground">{t("left")}</span>
      {canReopen ? (
        <Button size="sm" variant="secondary" disabled={open.isPending} onClick={() => open.mutate()}>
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
