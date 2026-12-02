import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/config/app.config";
import { useOrgKind } from "@/hooks/useOrgKind";
import { useCastAutoFlags } from "@/hooks/useQuickStart";
import { EVERYONE_STORED_NAME } from "./useCastDisplayName";

/**
 * Wraps the coverage step's ranking matrix. For a staffing org whose Everyone team is still
 * automatic, a suggestion to set up their own teams leads and the matrix sits behind
 * "Review the ranking". It is only a suggestion: the matrix is one click away and nothing
 * is blocked. Everyone else sees the matrix as before.
 */
export function OwnCastSuggestion({ children }: { children: ReactNode }): JSX.Element {
  const { t } = useTranslation("quickStart");
  const kind = useOrgKind();
  const { data: flags } = useCastAutoFlags();
  const [showMatrix, setShowMatrix] = useState(false);
  const everyone = flags?.find((f) => f.auto_kind === "everyone" && f.auto_sync);
  if (kind !== "staffing" || !everyone || showMatrix) {
    return <>{children}</>;
  }
  const teamName = everyone.name === EVERYONE_STORED_NAME ? t("everyone.name") : everyone.name;
  return (
    <div data-testid="own-cast-suggestion" className="space-y-2 rounded-card border border-accent-200 bg-accent-tint p-3">
      <p className="text-control font-semibold text-foreground">{t("everyone.suggestTitle")}</p>
      <p className="text-xs leading-snug text-muted-foreground">{t("everyone.suggestBody", { teamName })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild size="sm">
          <Link to={`${ROUTES.SETTINGS}?tab=casts-coverage`}>{t("everyone.suggestLink")}</Link>
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setShowMatrix(true)}>
          {t("everyone.suggestShowRanking")}
        </Button>
      </div>
    </div>
  );
}
