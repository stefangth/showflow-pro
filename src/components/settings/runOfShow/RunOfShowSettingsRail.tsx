import { useTranslation } from "react-i18next";
import { useSettingsAudit } from "@/hooks/useSettingsAudit";
import { formatDateDMY } from "@/lib/dates";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Skeleton } from "@/components/ui/skeleton";
import { RUN_OF_SHOW_AUDIT_KEYS } from "./auditKeys";

const KEY_LABEL_KEYS = {
  run_of_show_columns: "tab.keyLabels.columns",
  run_of_show_defaults: "tab.keyLabels.defaults",
  run_of_show_share_links: "tab.keyLabels.shareLinks",
  run_of_show_artist_access: "tab.keyLabels.artistAccess",
} as const;

/** About this tab plus the change history of the four keys (the Hire orders rail idiom). */
export function RunOfShowSettingsRail() {
  const { t } = useTranslation("settingsRunOfShow");
  const audit = useSettingsAudit(RUN_OF_SHOW_AUDIT_KEYS);
  const describe = (key: string) => {
    const labelKey = KEY_LABEL_KEYS[key as keyof typeof KEY_LABEL_KEYS];
    return t("tab.entryUpdated", { label: labelKey ? t(labelKey) : key });
  };
  return (
    <div className="flex flex-col gap-3 lg:sticky lg:top-4">
      <Card>
        <CardContent className="p-4">
          <Eyebrow>{t("tab.rail.aboutTitle")}</Eyebrow>
          <p className="m-0 mt-2 text-control text-muted-foreground">{t("tab.rail.aboutBody")}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <Eyebrow>{t("tab.rail.historyTitle")}</Eyebrow>
          <div className="mt-1">
            {audit.isLoading ? (
              <div className="mt-1.5 space-y-1.5">
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-3 w-full" />
              </div>
            ) : audit.isError ? (
              <Alert variant="destructive" className="mt-1.5 p-2.5">
                <AlertDescription className="text-control">{t("tab.rail.historyError")}</AlertDescription>
              </Alert>
            ) : (
              <>
                {(audit.data ?? []).length === 0 && (
                  <p className="m-0 mt-1.5 text-control text-muted-foreground">{t("tab.rail.historyEmpty")}</p>
                )}
                {(audit.data ?? []).map((e) => (
                  <div key={e.id} className="mt-2 border-t border-border pt-2 first:mt-1.5 first:border-t-0">
                    <p className="m-0 text-eyebrow text-muted-foreground">
                      {formatDateDMY(e.created_at.slice(0, 10))} · {e.actorName ?? t("tab.rail.systemActor")}
                    </p>
                    <p className="m-0 mt-0.5 text-control">{describe(e.key)}</p>
                  </div>
                ))}
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
