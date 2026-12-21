import { useTranslation } from "react-i18next";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";

/** How many names the one line editor cell spells out before it folds the rest into +N. */
export const COMPACT_NAMES = 2;

/**
 * A row's artist names. A cancelled booking keeps its name and gets a risk chip.
 *
 * `compact` (the editor grid) keeps the cell to one line: the first two names, truncated to the
 * column, then a +N chip whose tooltip lists everyone. A row of a whole cast then stays as tall as
 * any other row. A name no longer booked still shows its risk chip when it is spelled out, and
 * turns the +N chip risk coloured when it is folded in.
 */
export function RunOfShowArtistChips({
  artists,
  compact = false,
}: {
  artists: RunOfShowViewRow["artists"];
  compact?: boolean;
}) {
  const { t } = useTranslation("runOfShow");
  if (!compact) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {artists.map((a) => (
          <span key={a.artistId} className="inline-flex items-center gap-1.5">
            {a.name !== "" && <span>{a.name}</span>}
            {!a.stillBooked && (
              <StatusPill tone="risk">{t("artists.noLongerBooked")}</StatusPill>
            )}
          </span>
        ))}
      </div>
    );
  }

  // Names hidden from this reader (other artists, RLS) are blank: they still count.
  const shown = artists.slice(0, COMPACT_NAMES);
  const folded = artists.slice(COMPACT_NAMES);
  const shownNames = shown.map((a) => a.name).filter(Boolean).join(", ");
  const notBookedShown = shown.some((a) => !a.stillBooked);
  const notBookedFolded = folded.some((a) => !a.stillBooked);
  const listed = artists.filter((a) => a.name !== "");

  return (
    <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
      {shownNames && (
        <span className="min-w-0 truncate" title={shownNames}>
          {shownNames}
        </span>
      )}
      {notBookedShown && (
        <span className="shrink-0">
          <StatusPill tone="risk">{t("artists.noLongerBooked")}</StatusPill>
        </span>
      )}
      {folded.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={t("artists.allLabel", {
                count: artists.length,
                names: listed.map((a) => a.name).join(", "),
              })}
              className="shrink-0 rounded-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <StatusPill tone={notBookedFolded ? "risk" : "neutral"}>
                {t("artists.more", { count: folded.length })}
              </StatusPill>
            </button>
          </TooltipTrigger>
          <TooltipContent align="start" className="max-w-64">
            <p className="m-0 font-semibold">
              {t("artists.allTitle", { count: artists.length })}
            </p>
            <ul className="m-0 list-none p-0">
              {listed.map((a) => (
                <li key={a.artistId}>
                  {a.stillBooked
                    ? a.name
                    : t("artists.notBookedName", { name: a.name })}
                </li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
