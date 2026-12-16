import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";
import { useSaveRunOfShowSetting } from "@/hooks/useRunOfShowSettings";
import { runOfShowSettingsErrorKey, type RunOfShowSettingKey } from "@/lib/runOfShow/settings";

/** One card's save: writes one key, toasts `successMessage` or the mapped error. */
export function useSaveSettingWithToast() {
  const { t } = useTranslation("settingsRunOfShow");
  const mutation = useSaveRunOfShowSetting();
  const save = (key: RunOfShowSettingKey, value: Json, successMessage: string, onSuccess?: () => void) =>
    mutation.mutate(
      { key, value },
      {
        onSuccess: () => {
          toast.success(successMessage);
          onSuccess?.();
        },
        onError: (e) => toast.error(t(runOfShowSettingsErrorKey(e))),
      },
    );
  return { save, isPending: mutation.isPending };
}
