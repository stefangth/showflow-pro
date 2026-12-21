import { useTranslation } from "react-i18next";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/runOfShow/personFocus";

/** How many names the one line editor cell spells out before it folds the rest into +N. */
export const COMPACT_NAMES = 2;

/**
 * A row's artist names. A cancelled booking keeps its name and gets a risk chip.
 *
 * The full layout (read views) sets each name as a pill with an initials circle; the person in
 * focus gets the filled pill and the viewer's own pill says You.
 *
 * `compact` (the editor grid) keeps the cell to one line: the first two names, truncated to the
 * column, then a +N chip whose tooltip lists everyone. A row of a whole cast then stays as tall as
 * any other row. A name no longer booked still shows its risk chip when it is spelled out, and
 * turns the +N chip risk coloured when it is folded in.
 */
export function RunOfShowArtistChips({
  artists,
  compact = false,
  focusId = null,
  youId = null,
}: {
  artists: RunOfShowViewRow["artists"];
  compact?: boolean;
  /** Full layout: the person in focus, their chip filled. */
  focusId?: string | null;
  /** Full layout: the viewer's own chip, labelled You. */
  youId?: string | null;
}) {
  const { t } = useTranslation("runOfShow");
  if (!compact) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {artists.map((a) => {
          const focused = a.artistId === focusId;
          return (
            <span key={a.artistId} className="inline-flex items-center gap-1.5">
              {a.name !== "" && (
                <span
                  data-artist-chip={a.artistId}
                  data-focused={focused ? "true" : undefined}
                  className={cn(
                    "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-pill pl-0.5 pr-2.5 text-caption font-medium",
                    focused ? "bg-primary text-primary-foreground" : "bg-well-tint text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-5 place-items-center rounded-pill text-eyebrow font-semibold",
                      focused ? "bg-background text-accent-text" : "bg-accent-tint text-accent-text",
                    )}
                  >
                    {initials(a.name)}
                  </span>
                  <span>{a.name}</span>
                  {a.artistId === youId && (
                    <span className={cn("font-semibold", !focused && "text-accent-text")}>{t("artists.you")}</span>
                  )}
                </span>
              )}
              {!a.stillBooked && (
                <StatusPill tone="risk">{t("artists.noLongerBooked")}</StatusPill>
              )}
            </span>
          );
        })}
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
