import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useCastAutoFlags } from "@/hooks/useQuickStart";

/** The stored name of the automatic team. The UI shows the localised name instead, but
 *  only while the row still carries it: a renamed Everyone is the agency's own name. */
export const EVERYONE_STORED_NAME = "Everyone";

/** Display name for a cast: the localised "Everyone" for the automatic team that has not
 *  been renamed, the stored name for everything else. */
export function useCastDisplayName(): (cast: { id: string; name: string }) => string {
  const { t } = useTranslation("quickStart");
  const { data: flags } = useCastAutoFlags();
  return useCallback(
    (cast) => {
      const auto = flags?.find((f) => f.id === cast.id)?.auto_kind === "everyone";
      return auto && cast.name === EVERYONE_STORED_NAME ? t("everyone.name") : cast.name;
    },
    [flags, t],
  );
}
