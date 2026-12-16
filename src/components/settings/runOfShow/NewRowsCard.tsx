import { useTranslation } from "react-i18next";
import { useDerivedDraft } from "@/hooks/useDerivedDraft";
import type { Json } from "@/integrations/supabase/types";
import { formatDurationInput, parseDurationInput } from "@/lib/runOfShow/durationInput";
import {
  RUN_OF_SHOW_DEFAULTS_KEY,
  defaultsValue,
  type RunOfShowDefaults,
} from "@/lib/runOfShow/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveSettingWithToast } from "./useSaveSettingWithToast";

/**
 * The length a new item row gets in the editor (`run_of_show_defaults.item_seconds`). The
 * link expiry default in the same setting is edited on the Share links card; each card writes
 * the whole value with the other field as stored.
 */
export function NewRowsCard({ defaults, readOnly }: { defaults: RunOfShowDefaults; readOnly: boolean }) {
  const { t } = useTranslation("settingsRunOfShow");
  const stored = formatDurationInput(defaults.itemSeconds);
  const [text, setText] = useDerivedDraft<string>(stored, stored);
  const { save, isPending } = useSaveSettingWithToast();
  const seconds = parseDurationInput(text);
  const invalid = seconds === null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("newRows.title")}</CardTitle>
        <CardDescription>{t("newRows.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="ros-item-length">{t("newRows.itemLength")}</Label>
          <Input
            id="ros-item-length"
            inputMode="numeric"
            className="w-32 tabular-nums"
            value={text}
            disabled={readOnly}
            aria-invalid={invalid}
            aria-describedby="ros-item-length-hint"
            onChange={(e) => setText(e.target.value)}
          />
          <p id="ros-item-length-hint" className="m-0 text-control text-muted-foreground">
            {invalid ? t("newRows.itemLengthInvalid") : t("newRows.itemLengthHint")}
          </p>
        </div>
        <Button
          type="button"
          disabled={readOnly || isPending || invalid}
          onClick={() =>
            seconds !== null &&
            save(
              RUN_OF_SHOW_DEFAULTS_KEY,
              defaultsValue({ ...defaults, itemSeconds: seconds }) as unknown as Json,
              t("newRows.saved"),
            )
          }
        >
          {t("newRows.save")}
        </Button>
      </CardContent>
    </Card>
  );
}
