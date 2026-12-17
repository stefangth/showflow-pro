import { Trans, useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Metric } from "@/components/ui/metric";
import { formatDuration } from "@/lib/runOfShow/timing";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { SEGMENT_MAX_ROWS, pickedSeconds } from "./segments";

type Props = {
  /** Picked rows in sheet order. */
  rows: RunOfShowViewRow[];
  onClear: () => void;
  onSave: () => void;
};

/**
 * Sticky bar under the grid while rows are picked: "3 rows picked · 12:00", Clear and
 * Save as segment. Past SEGMENT_MAX_ROWS the save is disabled and the bar says why.
 */
export function SelectionBar({ rows, onClear, onSave }: Props) {
  const { t } = useTranslation("runOfShow");
  const tooMany = rows.length > SEGMENT_MAX_ROWS;
  return (
    <div
      role="region"
      aria-label={t("library.saveAsSegment")}
      className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-border bg-background px-3 py-2 text-control"
    >
      <span className="text-foreground">
        <Trans
          i18nKey="library.picked"
          ns="runOfShow"
          count={rows.length}
          components={{ m: <Metric size="body">{null}</Metric> }}
        />
        <span className="text-muted-foreground">
          {" · "}
          <Metric size="body">{formatDuration(pickedSeconds(rows))}</Metric>
        </span>
      </span>
      {tooMany && (
        <span className="text-muted-foreground">
          {t("library.pickLimit", { max: SEGMENT_MAX_ROWS })}
        </span>
      )}
      <span className="flex-1" />
      <Button type="button" variant="secondary" size="sm" onClick={onClear}>
        {t("library.clear")}
      </Button>
      <Button type="button" size="sm" disabled={tooMany} onClick={onSave}>
        {t("library.saveAsSegment")}
      </Button>
    </div>
  );
}
