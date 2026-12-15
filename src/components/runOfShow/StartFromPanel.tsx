import { Trans, useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Metric } from "@/components/ui/metric";
import { formatDateDMY } from "@/lib/dates";
import type { RunOfShowCopySource } from "@/lib/runOfShow/copySource";

type StartFromPanelProps = {
  /** The latest earlier date at the same venue, or null. */
  suggestion: RunOfShowCopySource | null;
  /** There are copy sources besides the suggestion (or any, when there is no suggestion). */
  hasOtherSources: boolean;
  onCopy: (sourceSheetId: string) => void;
  onPick: () => void;
  /** Given only when the date has no sheet yet. */
  onStartBlank?: () => void;
  busy: boolean;
};

/** A source's row count as a figure and a unit, e.g. "12 rows". */
export function CopySourceRowCount({ count }: { count: number }) {
  const { t } = useTranslation("runOfShow");
  return (
    <Trans t={t} i18nKey="copy.rowCount" values={{ count }} components={{ n: <Metric size="body">{null}</Metric> }} />
  );
}

/**
 * How an editor starts an empty run of show: from the suggested earlier date, from a
 * date they pick, or blank. With no sources it reads like the plain empty state.
 */
export function StartFromPanel({ suggestion, hasOtherSources, onCopy, onPick, onStartBlank, busy }: StartFromPanelProps) {
  const { t } = useTranslation("runOfShow");

  if (!suggestion && !hasOtherSources) {
    if (!onStartBlank) return null;
    return (
      <EmptyState
        title={t("editor.emptyTitle")}
        body={t("editor.emptyBody")}
        action={{ label: t("editor.startBlank"), onClick: () => !busy && onStartBlank() }}
      />
    );
  }

  return (
    <section
      aria-labelledby="run-of-show-start-from"
      className="rounded-card border border-dashed border-border px-8 py-10 text-center"
    >
      <h2 id="run-of-show-start-from" className="m-0 text-title font-semibold">
        {t("copy.title")}
      </h2>
      <p className="mx-auto mb-0 mt-2 max-w-md text-control text-muted-foreground">{t("copy.body")}</p>
      {suggestion && (
        <div className="mt-5 flex flex-col items-center gap-1.5">
          <Button disabled={busy} onClick={() => onCopy(suggestion.sheetId)}>
            {t("copy.suggestion", {
              date: formatDateDMY(suggestion.date),
              venue: suggestion.venue ?? t("copy.noVenue"),
            })}
          </Button>
          <span className="text-control text-muted-foreground">
            <CopySourceRowCount count={suggestion.rowCount} />
          </span>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {hasOtherSources && (
          <Button variant={suggestion ? "outline" : "default"} disabled={busy} onClick={onPick}>
            {suggestion ? t("copy.pickAnother") : t("copy.pickDate")}
          </Button>
        )}
        {onStartBlank && (
          <Button variant="secondary" disabled={busy} onClick={onStartBlank}>
            {t("editor.startBlank")}
          </Button>
        )}
      </div>
    </section>
  );
}
