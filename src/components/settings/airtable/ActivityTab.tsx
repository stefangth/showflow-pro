import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Metric } from "@/components/ui/metric";
import { cn } from "@/lib/utils";
import type { SyncLogSummary } from "@/data/airtableSync";

import { sourceLabel, statusBadge, type StatusTone } from "./console";
import { formatTimestampLocal } from "@/lib/dates";

interface ActivityTabProps {
  runs: SyncLogSummary[];
  loading?: boolean;
}

const GRID = "grid grid-cols-[minmax(130px,1.4fr)_minmax(64px,0.7fr)_repeat(5,minmax(56px,1fr))] gap-3";
// eslint-disable-next-line no-restricted-syntax -- non-standard tracking (0.1em)
const EYEBROW = "text-eyebrow font-semibold uppercase tracking-[0.1em] text-muted-foreground";

/** Status-badge colour by tone. Red uses the semantic destructive utilities;
 *  green/amber come from the DS CSS vars (not wired as Tailwind utilities). */
function badgeClass(tone: StatusTone): string {
  return tone === "red" ? "bg-destructive/10 text-destructive" : "";
}

function badgeStyle(tone: StatusTone): CSSProperties | undefined {
  if (tone === "green") return { background: "var(--green-100)", color: "var(--green-600)" };
  if (tone === "amber") return { background: "var(--amber-100)", color: "var(--amber-600)" };
  return undefined;
}

/** The Activity tab: the full run-history table, newest first. */
export function ActivityTab({ runs, loading }: ActivityTabProps) {
  const { t } = useTranslation('settingsAirtable');
  return (
    <div className="rounded-card border border-border bg-card shadow-sm">
      <div className="border-b border-border p-4">
        <h3 className="text-title-sm font-semibold tracking-tight">{t('activityTab.title')}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('activityTab.subtitle')}
        </p>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[620px]">
          <div className={cn(GRID, "border-b border-border bg-well-tint px-4 py-2.5", EYEBROW)}>
            <span>{t('activityTab.colStarted')}</span>
            <span>{t('activityTab.colSource')}</span>
            <span>{t('activityTab.colStatus')}</span>
            <span>{t('activityTab.colRead')}</span>
            <span>{t('activityTab.colNew')}</span>
            <span>{t('activityTab.colUpdated')}</span>
            <span>{t('activityTab.colHeld')}</span>
          </div>

          {loading ? (
            <>
              {[0, 1, 2].map((i) => (
                <div key={i} className={cn(GRID, "items-center border-b border-border px-4 py-2.5")}>
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-4 w-14" />
                  <Skeleton className="h-4 w-8" />
                  <Skeleton className="h-4 w-8" />
                  <Skeleton className="h-4 w-8" />
                  <Skeleton className="h-4 w-8" />
                </div>
              ))}
            </>
          ) : runs.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{t('activityTab.noRuns')}</p>
          ) : (
            runs.map((run) => {
              const badge = statusBadge(run.status, t);
              const held = run.held_count ?? 0;
              return (
                <div
                  key={run.id}
                  className={cn(GRID, "items-center border-b border-border px-4 py-2.5 text-xs")}
                >
                  <Metric className="text-xs text-muted-foreground">
                    {formatTimestampLocal(run.synced_at)}
                  </Metric>
                  <span>
                    <StatusPill tone="neutral">{sourceLabel(run.sync_type, t)}</StatusPill>
                  </span>
                  <span>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-chip px-1.5 py-0.5 text-eyebrow font-medium",
                        badgeClass(badge.tone),
                      )}
                      style={badgeStyle(badge.tone)}
                    >
                      {badge.label}
                    </span>
                  </span>
                  <Metric className="text-xs">{run.records_processed ?? 0}</Metric>
                  <Metric className="text-xs">{run.new_count ?? 0}</Metric>
                  <Metric className="text-xs">{run.updated_count ?? 0}</Metric>
                  <span className="tabular-nums" style={held > 0 ? { color: "var(--amber-600)" } : undefined}>{held}</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
