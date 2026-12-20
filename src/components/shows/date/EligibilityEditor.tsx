import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface EligibilityEditorProps {
  cities: { id: string; name: string }[];
  cityId: string | null;
  onCityChange: (cityId: string | null) => void;
  casts: { id: string; name: string }[];
  /** Casts that come in through the city: shown ticked and locked, labelled with the city. */
  inheritedCastIds: Set<string>;
  /** Extra casts added for this date only. */
  overrideCastIds: Set<string>;
  onToggleCast: (castId: string, on: boolean) => void;
  cityName: string | null;
  /** The caller's RequiredSkillsSection; it carries its own heading. */
  skillsSection: ReactNode;
  /** Null while unknown: hides the count line rather than claiming "0". */
  eligibleCount: number | null;
  onDone: () => void;
}

/** Body of the "Who can be asked" pop-out on the date rail: the city (which decides the
 *  inherited casts), extra casts for this date, and required skills. It replaced the date
 *  sheet's Setup tab; the rail owns the pop-out chrome and the sheet owns the mutations. */
export function EligibilityEditor({
  cities, cityId, onCityChange, casts, inheritedCastIds, overrideCastIds, onToggleCast,
  cityName, skillsSection, eligibleCount, onDone,
}: EligibilityEditorProps) {
  const { t } = useTranslation("showsDetail");
  const cityFieldId = useId();
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={cityFieldId} className="text-control">{t("showDateSheet.setup.city")}</Label>
        <Select value={cityId ?? "none"} onValueChange={(v) => onCityChange(v === "none" ? null : v)}>
          <SelectTrigger id={cityFieldId} aria-label={t("showDateSheet.setup.city")}>
            <SelectValue placeholder={t("showDateSheet.setup.selectCity")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("showDateSheet.setup.none")}</SelectItem>
            {cities.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <Eyebrow>{t("showDateSheet.eligibility.casts")}</Eyebrow>
        {casts.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("showDateSheet.setup.noCastsYet")}</p>
        ) : (
          <ul className="space-y-0.5">
            {casts.map((c) => {
              const inherited = inheritedCastIds.has(c.id);
              const added = overrideCastIds.has(c.id);
              const boxId = `${cityFieldId}-cast-${c.id}`;
              return (
                <li
                  key={c.id}
                  className={inherited ? "flex items-center gap-2 rounded-chip bg-well-tint px-2 py-1.5" : "flex items-center gap-2 rounded-chip px-2 py-1.5 hover:bg-hover-tint"}
                >
                  <Checkbox
                    id={boxId}
                    checked={inherited || added}
                    disabled={inherited}
                    onCheckedChange={(v) => onToggleCast(c.id, v === true)}
                  />
                  <label htmlFor={boxId} className="text-control">{c.name}</label>
                  {inherited && cityName && (
                    <span className="ml-auto text-xs text-muted-foreground">{t("showDateSheet.eligibility.fromCity", { city: cityName })}</span>
                  )}
                  {!inherited && added && (
                    <span className="ml-auto text-xs text-muted-foreground">{t("showDateSheet.eligibility.thisDateOnly")}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {cityName && casts.some((c) => inheritedCastIds.has(c.id)) && (
          <p className="px-2 pt-1 text-xs text-muted-foreground">
            {t("showDateSheet.eligibility.inheritedHint", { city: cityName })}
          </p>
        )}
      </div>

      {skillsSection}

      <div className="flex items-center justify-between gap-3">
        {eligibleCount !== null ? (
          <span className="text-xs text-muted-foreground">{t("showDateSheet.eligibility.count", { count: eligibleCount })}</span>
        ) : <span />}
        <Button type="button" size="sm" onClick={onDone}>{t("showDateSheet.eligibility.done")}</Button>
      </div>
    </div>
  );
}
