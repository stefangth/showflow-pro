import { Trans, useTranslation } from "react-i18next";
import { Eyebrow } from "@/components/ui/eyebrow";
import { KpiTile } from "@/components/ui/kpi-tile";
import { Metric } from "@/components/ui/metric";
import { StatusPill } from "@/components/ui/status-pill";
import { TONES } from "@/components/ui/tones";
import { formatDateDMY } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { PreviewSummary, SeasonPlan, Skip } from "@/lib/seasonImport/preview";

/** The count tiles across the top of the preview. The artists tile only shows with a list. */
export function SummaryTiles({ summary }: { summary: PreviewSummary }): JSX.Element {
  const { t } = useTranslation("seasonImport");
  const newNote = (total: number, fresh: number) =>
    total > 0 && fresh === total ? t("preview.note.allNew") : t("preview.note.new", { count: fresh });
  const tiles: Array<{ key: string; label: string; value: number; note?: string }> = [
    { key: "shows", label: t("preview.tiles.shows"), value: summary.shows.total, note: newNote(summary.shows.total, summary.shows.new) },
    { key: "dates", label: t("preview.tiles.dates"), value: summary.dates },
    { key: "cities", label: t("preview.tiles.cities"), value: summary.cities.total, note: newNote(summary.cities.total, summary.cities.new) },
    { key: "venues", label: t("preview.tiles.venues"), value: summary.venues },
  ];
  if (summary.artists) {
    tiles.push({
      key: "artists",
      label: t("preview.tiles.artists"),
      value: summary.artists.total,
      note: t("preview.note.alreadyHere", { count: summary.artists.alreadyHere }),
    });
  }
  return (
    <div className="@container">
      <div data-testid="season-preview-tiles" className="grid grid-cols-2 gap-2.5 @xl:grid-cols-5">
        {tiles.map((tile) => (
          <div key={tile.key} data-testid={`season-tile-${tile.key}`}>
            <KpiTile
              className="h-full border border-border"
              label={tile.label}
              value={String(tile.value)}
              note={tile.note}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function NewPill({ isNew }: { isNew: boolean }): JSX.Element {
  const { t } = useTranslation("seasonImport");
  return <StatusPill tone={isNew ? "accent" : "neutral"}>{isNew ? t("preview.pill.new") : t("preview.pill.here")}</StatusPill>;
}

/** The shows the import would create or reuse, with their date counts, then the cities. */
export function ShowsAndCities({ plan }: { plan: SeasonPlan }): JSX.Element {
  const { t } = useTranslation("seasonImport");
  return (
    <div className="grid gap-3 @container">
      <div className="rounded-card border border-border bg-card p-3">
        <table className="w-full text-control">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1.5 font-medium">{t("preview.table.show")}</th>
              <th className="py-1.5 text-right font-medium">{t("preview.table.dates")}</th>
            </tr>
          </thead>
          <tbody>
            {plan.shows.map((show) => (
              <tr key={show.key} className="border-t border-border">
                <td className="py-1.5">
                  <span className="mr-2 text-foreground">{show.subProgram || show.program}</span>
                  <NewPill isNew={show.showId === null} />
                </td>
                <td className="py-1.5 text-right">
                  <Metric size="body">{show.dateCount}</Metric>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.cities.length > 0 && (
        <div className="rounded-card border border-border bg-card p-3">
          <Eyebrow>{t("preview.cities")}</Eyebrow>
          <ul className="mt-2 flex flex-wrap gap-2">
            {plan.cities.map((city) => (
              <li key={city.key} className="flex items-center gap-1.5 text-control text-foreground">
                {city.name}
                <NewPill isNew={city.cityId === null} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** One line per skipped row: the row number and why, in the viewer's language. */
export function SkipList({ skips }: { skips: Skip[] }): JSX.Element {
  const { t } = useTranslation("seasonImport");
  const reason = (s: Skip): string => {
    switch (s.code) {
      case "missing_date": return t("skip.missing_date");
      case "invalid_date": return t("skip.invalid_date", { value: s.value ?? "" });
      case "past_date": return t("skip.past_date", { value: s.value ? formatDateDMY(s.value) : "" });
      case "duplicate_row": return t("skip.duplicate_row", { row: s.duplicateOf ?? "" });
      case "missing_show": return t("skip.missing_show");
      case "unknown_show": return t("skip.unknown_show", { value: s.value ?? "" });
      case "unknown_city": return t("skip.unknown_city", { value: s.value ?? "" });
    }
  };
  return (
    <ul data-testid="season-skips" className="text-control">
      {skips.map((s) => (
        <li key={`${s.rowIndex}-${s.code}`} className="flex gap-3 border-t border-border py-1.5">
          <span className={cn("shrink-0 font-medium", TONES.waiting.fg)}>
            <Trans
              t={t}
              i18nKey="preview.skips.row"
              values={{ row: s.rowIndex }}
              components={[<Metric key="row" size="body">{""}</Metric>]}
            />
          </span>
          <span className="text-foreground">{reason(s)}</span>
        </li>
      ))}
    </ul>
  );
}
