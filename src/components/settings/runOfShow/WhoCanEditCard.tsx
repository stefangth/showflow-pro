import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ROUTES } from "@/config/app.config";
import { useCapability } from "@/hooks/useCapabilities";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";

/** Read-only summary of who may edit; the Production Team right lives in Roles and rights. */
export function WhoCanEditCard({ artistAccess, isAdmin }: { artistAccess: boolean; isAdmin: boolean }) {
  const { t } = useTranslation("settingsRunOfShow");
  const producersCanEdit = useCapability("producer_can_edit_run_of_show");
  const rows: { who: string; value: string; on: boolean }[] = [
    { who: t("whoCanEdit.admins"), value: t("whoCanEdit.adminsValue"), on: true },
    {
      who: t("whoCanEdit.producers"),
      value: producersCanEdit ? t("whoCanEdit.producersOn") : t("whoCanEdit.producersOff"),
      on: producersCanEdit,
    },
    {
      who: t("whoCanEdit.artists"),
      value: artistAccess ? t("whoCanEdit.artistsOn") : t("whoCanEdit.artistsOff"),
      on: false,
    },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("whoCanEdit.title")}</CardTitle>
        <CardDescription>{t("whoCanEdit.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="m-0 list-none divide-y divide-border p-0" data-testid="who-can-edit">
          {rows.map((r) => (
            <li key={r.who} className="flex items-center justify-between gap-3 py-2 text-control">
              <span className="font-medium">{r.who}</span>
              <StatusPill tone={r.on ? "confirmed" : "neutral"}>{r.value}</StatusPill>
            </li>
          ))}
        </ul>
        {isAdmin ? (
          <Link to={`${ROUTES.SETTINGS}?tab=permissions`} className="text-control text-accent-text underline">
            {t("whoCanEdit.rolesLink")}
          </Link>
        ) : (
          <p className="m-0 text-control text-muted-foreground">{t("whoCanEdit.rolesNote")}</p>
        )}
      </CardContent>
    </Card>
  );
}
