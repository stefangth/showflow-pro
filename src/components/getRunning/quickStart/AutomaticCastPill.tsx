import { useTranslation } from "react-i18next";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The "Automatic" marker on the Everyone team, shown wherever casts are listed or ranked
 * while the team still syncs new people. Renders nothing once the team is manual.
 * `inInteractive`: the pill sits inside a button or link, so its tooltip trigger must not
 * be a second tab stop nested in it (hover still shows the tooltip).
 */
export function AutomaticCastPill({
  autoSync,
  inInteractive = false,
}: {
  autoSync: boolean;
  inInteractive?: boolean;
}): JSX.Element | null {
  const { t } = useTranslation("quickStart");
  if (!autoSync) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="shrink-0" tabIndex={inInteractive ? undefined : 0}>
          <StatusPill tone="accent">{t("everyone.pill")}</StatusPill>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{t("everyone.tooltip")}</TooltipContent>
    </Tooltip>
  );
}
