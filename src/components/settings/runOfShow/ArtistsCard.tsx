import { useTranslation } from "react-i18next";
import { RUN_OF_SHOW_ARTIST_ACCESS_KEY } from "@/lib/runOfShow/settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useSaveSettingWithToast } from "./useSaveSettingWithToast";

/** Whether booked artists can read the run of show (`run_of_show_artist_access`, admin only). */
export function ArtistsCard({ enabled, isAdmin }: { enabled: boolean; isAdmin: boolean }) {
  const { t } = useTranslation("settingsRunOfShow");
  const { save, isPending } = useSaveSettingWithToast();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("artists.title")}</CardTitle>
        <CardDescription>{t("artists.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-3">
          <Switch
            id="ros-artist-access"
            checked={enabled}
            disabled={!isAdmin || isPending}
            onCheckedChange={(on) =>
              save(RUN_OF_SHOW_ARTIST_ACCESS_KEY, on, on ? t("artists.savedOn") : t("artists.savedOff"))
            }
          />
          <div className="space-y-0.5">
            <Label htmlFor="ros-artist-access">{t("artists.switchLabel")}</Label>
            {!enabled && <p className="m-0 text-control text-muted-foreground">{t("artists.offHint")}</p>}
            {!isAdmin && <p className="m-0 text-control text-muted-foreground">{t("tab.adminOnly")}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
