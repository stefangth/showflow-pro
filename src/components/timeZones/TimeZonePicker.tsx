import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronsUpDown, Globe2, LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Metric } from "@/components/ui/metric";
import { cn } from "@/lib/utils";
import { allTimeZones, zoneCity, zoneOffsetLabel, zoneRegion } from "@/lib/timeZones";

/** Value for "Automatic: follow this device" (stored as null on the profile). */
export const AUTOMATIC = "auto";
/** Value for "Same as workspace" (stored as null on a city). */
export const INHERIT = "";

interface Props {
  id?: string;
  /** An IANA zone, AUTOMATIC or INHERIT. */
  value: string;
  onChange: (value: string) => void;
  /** Offer "Automatic" following this detected zone. */
  automaticZone?: string;
  /** Offer "Same as workspace" showing this zone. */
  inheritZone?: string;
  /** Zones listed first. */
  suggested?: string[];
  /** Replaces the default full-width trigger (e.g. an icon button). */
  trigger?: ReactNode;
  className?: string;
  disabled?: boolean;
}

function ZoneLine({ zone }: { zone: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <span className="truncate">{zoneCity(zone)}</span>
      <span className="truncate text-xs text-muted-foreground">{zoneRegion(zone)}</span>
      <Metric size="body" className="ml-auto shrink-0 text-muted-foreground">{zoneOffsetLabel(zone)}</Metric>
    </span>
  );
}

const itemValue = (zone: string) => zone.replace(/_/g, " ");

/** Searchable IANA time zone picker (Popover + Command, like the artist picker). */
export function TimeZonePicker({ id, value, onChange, automaticZone, inheritZone, suggested = [], trigger, className, disabled }: Props) {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const zones = useMemo(() => allTimeZones().filter((z) => !suggested.includes(z)), [suggested]);
  const effective = value === AUTOMATIC ? automaticZone ?? "" : value === INHERIT ? inheritZone ?? "" : value;
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  const selectedItem =
    value === AUTOMATIC ? "automatic" : value === INHERIT ? "workspace" : suggested.includes(value) ? `suggested ${itemValue(value)}` : itemValue(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn("w-full justify-between font-normal", className)}
          >
            <span className="flex min-w-0 items-baseline gap-2">
              {value === AUTOMATIC && <span className="text-muted-foreground">{t("timeZone.automaticPrefix")}</span>}
              {value === INHERIT && <span className="text-muted-foreground">{t("timeZone.workspacePrefix")}</span>}
              {effective && <span className="truncate">{zoneCity(effective)}</span>}
              {effective && <Metric size="body" className="text-muted-foreground">{zoneOffsetLabel(effective)}</Metric>}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align={trigger ? "end" : "start"} className={cn("p-0", trigger ? "w-80" : "w-[var(--radix-popover-trigger-width)] min-w-72")}>
        <Command defaultValue={selectedItem}>
          <CommandInput placeholder={t("timeZone.search")} />
          <CommandList className="max-h-72">
            <CommandEmpty>{t("timeZone.noMatch")}</CommandEmpty>
            {(automaticZone || inheritZone || suggested.length > 0) && (
              <CommandGroup heading={t("timeZone.suggested")}>
                {automaticZone && (
                  <CommandItem value="automatic" keywords={[automaticZone]} onSelect={() => pick(AUTOMATIC)}>
                    <LocateFixed className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{t("timeZone.automatic")}</span>
                      <span className="text-xs text-muted-foreground">
                        {t("timeZone.automaticHint", { city: zoneCity(automaticZone), offset: zoneOffsetLabel(automaticZone) })}
                      </span>
                    </span>
                    {value === AUTOMATIC && <Check className="ml-2 h-4 w-4" />}
                  </CommandItem>
                )}
                {inheritZone && (
                  <CommandItem value="workspace" keywords={[inheritZone]} onSelect={() => pick(INHERIT)}>
                    <Globe2 className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{t("timeZone.sameAsWorkspace")}</span>
                      <span className="text-xs text-muted-foreground">
                        {zoneCity(inheritZone)}, {zoneOffsetLabel(inheritZone)}
                      </span>
                    </span>
                    {value === INHERIT && <Check className="ml-2 h-4 w-4" />}
                  </CommandItem>
                )}
                {suggested.map((z) => (
                  <CommandItem key={`s-${z}`} value={`suggested ${itemValue(z)}`} onSelect={() => pick(z)}>
                    <ZoneLine zone={z} />
                    {value === z && <Check className="ml-2 h-4 w-4" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandSeparator />
            <CommandGroup heading={t("timeZone.all")}>
              {zones.map((z) => (
                <CommandItem key={z} value={itemValue(z)} onSelect={() => pick(z)}>
                  <ZoneLine zone={z} />
                  {value === z && <Check className="ml-2 h-4 w-4" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
