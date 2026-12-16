import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ROUTES } from "@/config/app.config";
import { useAuth } from "@/features/auth/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** What the module does, shown while the org is not entitled to it. */
export function RunOfShowOffState() {
  const { t } = useTranslation("settingsRunOfShow");
  const { isSuperAdmin } = useAuth();
  return (
    <Card data-testid="run-of-show-settings-off">
      <CardHeader>
        <CardTitle className="font-display">{t("off.title")}</CardTitle>
        <CardDescription>{t("off.body")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="m-0 text-body">{t("off.ask")}</p>
        {isSuperAdmin && (
          <Link to={ROUTES.PLATFORM} className="text-control text-accent-text underline">
            {t("off.platformLink")}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
