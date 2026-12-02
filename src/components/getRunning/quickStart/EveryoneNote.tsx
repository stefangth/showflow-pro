import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ROUTES } from "@/config/app.config";
import { useOrgKind } from "@/hooks/useOrgKind";

/**
 * The explainer on the quick start's Add staff step (staffing only): everyone the agency
 * adds joins the automatic "Everyone" team, which is ranked first in every city, plus the
 * nudge to set up their own teams above it. Production orgs have no automatic team, so
 * nothing renders for them.
 */
export function EveryoneNote(): JSX.Element | null {
  const { t } = useTranslation("quickStart");
  const kind = useOrgKind();
  if (kind !== "staffing") return null;
  const teamName = t("everyone.name");
  return (
    <div data-testid="everyone-note" className="space-y-2 rounded-card border border-accent-200 bg-accent-tint p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-control font-semibold text-foreground">{t("everyone.noteTitle", { teamName })}</p>
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>
              <StatusPill tone="accent">{t("everyone.pill")}</StatusPill>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">{t("everyone.tooltip")}</TooltipContent>
        </Tooltip>
      </div>
      <p className="text-xs leading-[17px] text-muted-foreground">{t("everyone.note")}</p>
      <p className="text-xs leading-[17px] text-muted-foreground">
        {t("everyone.nudge", { teamName })}{" "}
        <Link
          to={`${ROUTES.SETTINGS}?tab=casts-coverage`}
          className="font-medium text-accent-600 underline-offset-2 hover:underline"
        >
          {t("everyone.link")}
        </Link>
      </p>
    </div>
  );
}
