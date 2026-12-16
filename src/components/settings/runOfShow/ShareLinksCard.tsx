import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";
import {
  useLiveRunOfShowShareLinkCount,
  useRevokeAllRunOfShowShareLinks,
} from "@/hooks/useRunOfShowSettings";
import type { ShareExpiryOption } from "@/lib/runOfShow/publicView";
import {
  RUN_OF_SHOW_DEFAULTS_KEY,
  RUN_OF_SHOW_SHARE_LINKS_KEY,
  SHARE_EXPIRY_OPTIONS,
  defaultsValue,
  runOfShowSettingsErrorKey,
  type RunOfShowDefaults,
} from "@/lib/runOfShow/settings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Metric } from "@/components/ui/metric";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useSaveSettingWithToast } from "./useSaveSettingWithToast";

type Confirm = "switchOff" | "revokeAll" | null;

/**
 * Share links: the org switch (admin only; switching it off revokes every live link in the
 * same transaction), the default "Links end" day for the share dialog (editors), and the live
 * link count with "Turn off all links" (editors).
 */
export function ShareLinksCard({
  enabled,
  defaults,
  isAdmin,
  readOnly,
}: {
  enabled: boolean;
  defaults: RunOfShowDefaults;
  isAdmin: boolean;
  readOnly: boolean;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  const { save, isPending } = useSaveSettingWithToast();
  const liveCount = useLiveRunOfShowShareLinkCount(enabled && !readOnly);
  const revokeAll = useRevokeAllRunOfShowShareLinks();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const live = liveCount.data ?? 0;

  const setSharing = (on: boolean) =>
    save(RUN_OF_SHOW_SHARE_LINKS_KEY, on, on ? t("shareLinks.savedOn") : t("shareLinks.savedOff"));

  const onRevokeAll = () =>
    revokeAll.mutate(undefined, {
      onSuccess: (count) => toast.success(t("shareLinks.turnedOff", { count })),
      onError: (e) => toast.error(t(runOfShowSettingsErrorKey(e))),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("shareLinks.title")}</CardTitle>
        <CardDescription>{t("shareLinks.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          <Switch
            id="ros-share-links"
            checked={enabled}
            disabled={!isAdmin || isPending}
            onCheckedChange={(on) => (on ? setSharing(true) : setConfirm("switchOff"))}
          />
          <div className="space-y-0.5">
            <Label htmlFor="ros-share-links">{t("shareLinks.switchLabel")}</Label>
            <p className="m-0 text-control text-muted-foreground">
              {enabled ? t("shareLinks.onHint") : t("shareLinks.offHint")}
            </p>
            {!isAdmin && <p className="m-0 text-control text-muted-foreground">{t("tab.adminOnly")}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ros-links-end">{t("shareLinks.linksEnd")}</Label>
          <Select
            value={defaults.shareExpiry}
            disabled={readOnly || isPending}
            onValueChange={(v) =>
              save(
                RUN_OF_SHOW_DEFAULTS_KEY,
                defaultsValue({ ...defaults, shareExpiry: v as ShareExpiryOption }) as unknown as Json,
                t("shareLinks.expirySaved"),
              )
            }
          >
            <SelectTrigger id="ros-links-end" className="w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SHARE_EXPIRY_OPTIONS.map((o) => (
                <SelectItem key={o} value={o}>
                  {t(`shareLinks.expiry.${o}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="m-0 text-control text-muted-foreground">{t("shareLinks.linksEndHint")}</p>
        </div>

        {enabled && !readOnly && (
          <div className="flex flex-wrap items-center gap-3" data-testid="share-links-live">
            {liveCount.isLoading ? (
              <span className="text-control text-muted-foreground">{t("shareLinks.liveLinksLoading")}</span>
            ) : (
              <span className="text-control">
                <Metric size="body">{live}</Metric> {t("shareLinks.liveLinks", { count: live })}
              </span>
            )}
            {live > 0 && (
              <Button
                type="button"
                variant="secondary"
                disabled={revokeAll.isPending}
                onClick={() => setConfirm("revokeAll")}
              >
                {t("shareLinks.turnOffAll")}
              </Button>
            )}
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "revokeAll" ? t("shareLinks.turnOffAllTitle") : t("shareLinks.switchOffTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "revokeAll" ? t("shareLinks.turnOffAllBody") : t("shareLinks.switchOffBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("shareLinks.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirm === "revokeAll") onRevokeAll();
                else setSharing(false);
                setConfirm(null);
              }}
            >
              {confirm === "revokeAll" ? t("shareLinks.turnOffAllConfirm") : t("shareLinks.switchOffConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
