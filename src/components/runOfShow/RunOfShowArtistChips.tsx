import { useTranslation } from "react-i18next";
import { StatusPill } from "@/components/ui/status-pill";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";

/** A row's artist names. A cancelled booking keeps its name and gets a risk chip. */
export function RunOfShowArtistChips({
  artists,
}: {
  artists: RunOfShowViewRow["artists"];
}) {
  const { t } = useTranslation("runOfShow");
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
