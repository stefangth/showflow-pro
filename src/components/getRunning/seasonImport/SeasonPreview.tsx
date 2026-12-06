import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Skeleton } from "@/components/ui/skeleton";
import { useSeasonImportActions, type SeasonCommitResult, type SeasonVia } from "@/hooks/useSeasonImport";
import { summarizePreview, type ArtistListPreview, type Skip } from "@/lib/seasonImport/preview";
import { ArtistListField } from "./ArtistListField";
import { ShowsAndCities, SkipList, SummaryTiles } from "./SeasonPreviewParts";

export type SeasonDoneData = SeasonCommitResult & { skips: Skip[]; via: SeasonVia };

/**
 * The dry run, shown before anything is saved: what the import would create, which rows
 * it would skip and why, and an optional artist list. "Create my season" commits exactly
 * once (disabled while pending, and the handler refuses to re-enter).
 */
export function SeasonPreview({
  via,
  orgId,
  onBack,
  onDone,
}: {
  via: SeasonVia;
  orgId: string;
  onBack: () => void;
  onDone: (data: SeasonDoneData) => void;
}): JSX.Element {
  const { t } = useTranslation("seasonImport");
  const { preview, checkArtists, commit, sheetLoading } = useSeasonImportActions(orgId, via);
  const [artists, setArtists] = useState<ArtistListPreview | null>(null);
  const committing = useRef(false);

  // One dry run on arrival, once the saved sheet settings have loaded.
  const started = useRef(false);
  const runPreview = preview.mutate;
  useEffect(() => {
    if (sheetLoading || started.current) return;
    started.current = true;
    runPreview();
  }, [sheetLoading, runPreview]);

  const data = preview.data ?? null;
  const summary = data ? summarizePreview(data.plan, artists) : null;
  const busy = preview.isPending || commit.isPending || checkArtists.isPending;
  const confirmDisabled = busy || !summary || summary.dates === 0;

  const handleCheckArtists = (url: string) => {
    setArtists(null);
    checkArtists.mutate(url, { onSuccess: setArtists });
  };

  const handleConfirm = () => {
    if (committing.current || !data || confirmDisabled) return;
    committing.current = true;
    commit.mutate(
      { plan: data.plan, rows: data.rows, artists },
      {
        onSuccess: (res) => onDone({ ...res, skips: data.plan.skips, via }),
        onError: () => toast.error(t("preview.commitError")),
        onSettled: () => {
          committing.current = false;
        },
      },
    );
  };

  return (
    <div data-testid="season-preview" className="space-y-4">
      <div>
        <Eyebrow tone="accent">{t("preview.eyebrow")}</Eyebrow>
        <h2 className="mt-1 text-title-sm font-semibold tracking-tight text-foreground">{t("preview.title")}</h2>
        {data && (
          <p className="mt-1 text-control text-muted-foreground">
            {t(`preview.source.${via}`, { count: data.plan.rowsRead })}
          </p>
        )}
      </div>

      {!data && preview.isPending && (
        <div className="space-y-2" aria-busy="true">
          <p className="text-control text-muted-foreground">{t("preview.loading")}</p>
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {!data && preview.isError && <p className="text-control text-destructive">{t(via === "airtable" ? "preview.error_airtable" : "preview.error")}</p>}

      {data && summary && (
        <>
          <SummaryTiles summary={summary} />
          {summary.dates === 0 && <p className="text-control text-muted-foreground">{t(via === "airtable" ? "preview.empty_airtable" : "preview.empty")}</p>}
          {data.plan.shows.length > 0 && <ShowsAndCities plan={data.plan} />}
          {summary.skips.length > 0 && (
            <div className="rounded-card border border-border bg-card p-3">
              <Eyebrow tone="waiting">{t("preview.skips.title", { count: summary.skips.length })}</Eyebrow>
              <div className="mt-2">
                <SkipList skips={summary.skips} />
              </div>
              <p className="mt-2 text-caption text-muted-foreground">{t(via === "airtable" ? "preview.skips.hint_airtable" : "preview.skips.hint")}</p>
            </div>
          )}
          <ArtistListField
            onCheck={handleCheckArtists}
            pending={checkArtists.isPending}
            error={checkArtists.error}
          />
          <div className="flex items-start gap-2.5 rounded-field bg-well-tint p-3 text-control text-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p>{t("preview.nobody")}</p>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-3">
        <Button type="button" variant="outline" size="sm" onClick={onBack} disabled={commit.isPending}>
          {t("preview.actions.back")}
        </Button>
        <div className="flex flex-wrap gap-2.5">
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => runPreview()}>
            {t("preview.actions.again")}
          </Button>
          <Button type="button" size="sm" disabled={confirmDisabled} onClick={handleConfirm}>
            {commit.isPending ? t("preview.actions.saving") : t("preview.actions.confirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}
