import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Metric } from "@/components/ui/metric";
import type { SeasonDoneData } from "./SeasonPreview";
import { SkipList } from "./SeasonPreviewParts";

/** After confirming: what went in, what was skipped, and where to go next. */
export function SeasonDone({ data, onClose }: { data: SeasonDoneData; onClose: () => void }): JSX.Element {
  const { t } = useTranslation("seasonImport");
  const [showSkips, setShowSkips] = useState(false);
  const metric = <Metric size="body" className="font-semibold text-foreground">{""}</Metric>;

  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        <Eyebrow tone="accent">{t("done.eyebrow")}</Eyebrow>
        <p data-testid="season-done-summary" className="text-body text-foreground">
          {data.newShows > 0 ? (
            <Trans
              t={t}
              i18nKey="done.summary"
              values={{
                showCount: data.newShows,
                dateCount: data.dates,
                showsWord: t("done.showsWord", { count: data.newShows }),
                datesWord: t("done.datesWord", { count: data.dates }),
              }}
              components={[metric, metric]}
            />
          ) : (
            <Trans
              t={t}
              i18nKey="done.summaryDatesOnly"
              values={{ dateCount: data.dates, datesWord: t("done.datesWord", { count: data.dates }) }}
              components={[metric]}
            />
          )}{" "}
          {data.skipped > 0 && t("done.skipped", { count: data.skipped })}
        </p>
        {data.artistsAdded !== null && (
          <p className="text-control text-foreground">{t("done.artists", { count: data.artistsAdded })}</p>
        )}
        {data.artistsFailed && <p className="text-control text-destructive">{t("done.artistsFailed")}</p>}
        {data.via === "airtable" && <p className="text-control text-muted-foreground">{t("done.airtable")}</p>}
        <p className="text-control text-muted-foreground">{t("done.next")}</p>
        {data.skips.length > 0 && (
          <>
            <button
              type="button"
              className="text-control font-medium text-accent-text hover:underline"
              aria-expanded={showSkips}
              onClick={() => setShowSkips((v) => !v)}
            >
              {showSkips ? t("done.hideSkipped") : t("done.seeSkipped")}
            </button>
            {showSkips && <SkipList skips={data.skips} />}
          </>
        )}
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label={t("done.close")} onClick={onClose}>
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
