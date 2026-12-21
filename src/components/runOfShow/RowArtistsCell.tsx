import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { BookedArtist } from "@/data/runOfShow";
import { useSetRowArtists } from "@/hooks/useRunOfShow";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { RunOfShowArtistChips } from "./RunOfShowArtistChips";

type Props = {
  rowId: string;
  artists: RunOfShowViewRow["artists"];
  /** Booked (soft_booked or confirmed) artists of the date. */
  booked: BookedArtist[];
  bookingFlowOn: boolean;
};

/**
 * The artists of one row for editors: chips plus a picker. (Readers get RunOfShowReadTable,
 * which renders the chips alone.) Each toggle saves
 * the full new id list at once, keeping the linked order and appending new ones. Linked
 * artists whose booking is gone stay listed (checked) so they can be removed.
 */
export function RowArtistsCell({
  rowId,
  artists,
  booked,
  bookingFlowOn,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const [open, setOpen] = useState(false);
  const setArtists = useSetRowArtists();

  const linkedIds = artists.map((a) => a.artistId);
  const bookedList = bookingFlowOn ? booked : [];
  const options = [
    ...artists
      .filter((a) => !bookedList.some((b) => b.artistId === a.artistId))
      .map((a) => ({ id: a.artistId, name: a.name })),
    ...bookedList.map((b) => ({ id: b.artistId, name: b.name })),
  ];

  const toggle = (id: string) => {
    const next = linkedIds.includes(id)
      ? linkedIds.filter((x) => x !== id)
      : [...linkedIds, id];
    setArtists.mutate({ rowId, artistIds: next });
  };

  return (
    // One line, so a row with a whole cast stays as tall as any other: two names, then +N.
    <div className="flex min-w-0 items-center gap-1">
      <div className="min-w-0">
        <RunOfShowArtistChips artists={artists} compact />
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="shrink-0" aria-label={t("artists.choose")}>
            <UserPlus className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <Command>
            {options.length > 0 && (
              <CommandInput placeholder={t("artists.search")} />
            )}
            {bookedList.length === 0 && (
              <p className="px-3 py-3 text-control text-muted-foreground">
                {t("artists.noneBooked")}
              </p>
            )}
            <CommandList>
              {options.length > 0 && (
                <>
                  <CommandEmpty>{t("artists.noMatch")}</CommandEmpty>
                  <CommandGroup>
                    {options.map((o) => {
                      const linked = linkedIds.includes(o.id);
                      return (
                        <CommandItem
                          key={o.id}
                          value={`${o.name} ${o.id}`}
                          disabled={setArtists.isPending}
                          onSelect={() => toggle(o.id)}
                        >
                          <Check
                            aria-hidden
                            className={
                              linked ? "mr-2 h-4 w-4" : "mr-2 h-4 w-4 opacity-0"
                            }
                          />
                          {o.name}
                          {linked && (
                            <span className="sr-only">
                              {t("artists.linkedState")}
                            </span>
                          )}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
