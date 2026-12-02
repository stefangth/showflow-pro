import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ROUTES } from "@/config/app.config";
import { useOrgKind } from "@/hooks/useOrgKind";
import { useCastAutoFlags } from "@/hooks/useQuickStart";
import { EVERYONE_STORED_NAME } from "./useCastDisplayName";

/**
 * The explainer on the quick start's Add staff step (staffing only): everyone the agency
 * adds joins the automatic "Everyone" team, which is ranked first in every city, plus the
 * nudge to set up their own teams above it.
 *
 * Every sentence here is a claim about a live automatic team, so the note renders only while
 * one exists AND is still syncing. A staffing org that never got Everyone (it already had
 * teams), deleted it, or switched it to manual sees nothing rather than a false promise.
 * Production orgs never have one.
 */
export function EveryoneNote(): JSX.Element | null {
  const { t } = useTranslation("quickStart");
  const kind = useOrgKind();
  const { data: flags } = useCastAutoFlags();
  const everyone = flags?.find((f) => f.auto_kind === "everyone" && f.auto_sync);
  if (kind !== "staffing" || !everyone) return null;
  // The localised name while the row still carries the stored one; a rename is the agency's.
  const teamName = everyone.name === EVERYONE_STORED_NAME ? t("everyone.name") : everyone.name;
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
      <p className="text-xs leading-snug text-muted-foreground">{t("everyone.note")}</p>
      <p className="text-xs leading-snug text-muted-foreground">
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
