import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useRunOfShowTemplateDates } from "@/hooks/useRunOfShow";
import { runOfShowPath } from "@/config/app.config";
import { formatDateWithWeekday } from "@/lib/dates";
import { Metric } from "@/components/ui/metric";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * "Used on" for one template: "Not yet" at 0, else a link-styled count that opens the dates
 * made from it, each linking to that date's run of show. The dates load only once opened.
 */
export function UsedOnPopover({ templateId, count }: { templateId: string; count: number }) {
  const { t } = useTranslation("settingsRunOfShow");
  const [open, setOpen] = useState(false);
  const dates = useRunOfShowTemplateDates(open ? templateId : null);

  if (count === 0) {
    return <span className="text-muted-foreground">{t("library.templates.notYet")}</span>;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="whitespace-nowrap font-medium text-accent-text hover:underline">
          <Metric size="body">{count}</Metric> {t("library.templates.usedOnUnit", { count })}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        {dates.isLoading ? (
          <div className="space-y-2 p-1" aria-label={t("library.templates.datesLoading")}>
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : dates.isError ? (
          <p className="m-0 p-2 text-control text-destructive">{t("library.templates.datesError")}</p>
        ) : !dates.data || dates.data.length === 0 ? (
          <p className="m-0 p-2 text-control text-muted-foreground">{t("library.templates.datesEmpty")}</p>
        ) : (
          <ul className="m-0 max-h-72 list-none space-y-0.5 overflow-y-auto p-0">
            {dates.data.map((d) => (
              <li key={d.showDateId}>
                <Link
                  to={runOfShowPath(d.showDateId)}
                  className="block rounded-control px-2 py-1.5 text-control hover:bg-hover-tint"
                >
                  <Metric size="body" className="font-medium text-foreground">
                    {formatDateWithWeekday(d.date)}
                  </Metric>
                  <span className="block truncate text-muted-foreground">
                    {[d.showTitle, d.venue].filter(Boolean).join(", ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
