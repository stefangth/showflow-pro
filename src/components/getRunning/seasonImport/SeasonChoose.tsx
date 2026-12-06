import { useTranslation } from "react-i18next";
import { Database, FileSpreadsheet, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import type { SeasonVia } from "@/hooks/useSeasonImport";

const OPTIONS: Array<{ via: SeasonVia; icon: LucideIcon }> = [
  { via: "sheet", icon: FileSpreadsheet },
  { via: "airtable", icon: Database },
];

/** The card at rest: bring a sheet, connect Airtable, or close it and set up by hand.
 *  Airtable is only offered when the viewer may run its dry run (`allowAirtable`). */
export function SeasonChoose({
  saving,
  allowAirtable,
  onPick,
  onByHand,
}: {
  saving: boolean;
  allowAirtable: boolean;
  onPick: (via: SeasonVia) => void;
  onByHand: () => void;
}): JSX.Element {
  const { t } = useTranslation("seasonImport");
  return (
    <>
      <Eyebrow tone="accent">{t("card.eyebrow")}</Eyebrow>
      <h2 className="mt-1 text-title-sm font-semibold tracking-tight text-foreground">{t("card.title")}</h2>
      <p className="mt-1 text-control text-muted-foreground">{t("card.body")}</p>
      <div className="@container mt-3">
        <div className="grid gap-3 @lg:grid-cols-2">
          {OPTIONS.filter((o) => allowAirtable || o.via !== "airtable").map(({ via, icon: Icon }) => (
            <div key={via} className="flex flex-col gap-2.5 rounded-card border border-border bg-card p-3.5">
              <span className="grid h-8 w-8 place-items-center rounded-control bg-well-tint">
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </span>
              <div>
                <p className="text-body font-semibold text-foreground">{t(`card.${via}.title`)}</p>
                <p className="mt-0.5 text-control text-muted-foreground">{t(`card.${via}.body`)}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={via === "sheet" ? "default" : "secondary"}
                className="self-start"
                disabled={saving}
                onClick={() => onPick(via)}
              >
                {t(`card.${via}.button`)}
              </Button>
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="mt-3 block text-control font-medium text-accent-text hover:underline"
        onClick={onByHand}
      >
        {t("card.byHand")}
      </button>
    </>
  );
}
