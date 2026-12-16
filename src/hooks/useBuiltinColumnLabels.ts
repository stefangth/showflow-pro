import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { BuiltinLabels } from "@/lib/runOfShow/columns";

/**
 * Localized default names of the built-in run of show columns, from `runOfShow:columns.*`
 * (time, duration, title, artists), so they follow the language and the org's vocabulary.
 * A typed name on the sheet wins over these (see resolveColumns).
 */
export function useBuiltinColumnLabels(): BuiltinLabels {
  const { t } = useTranslation("runOfShow");
  return useMemo(
    () => ({
      time: t("columns.time"),
      duration: t("columns.duration"),
      title: t("columns.title"),
      artists: t("columns.artists"),
    }),
    [t],
  );
}
