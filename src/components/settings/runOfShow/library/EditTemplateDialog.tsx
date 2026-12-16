import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { RunOfShowTemplate } from "@/data/runOfShow";
import { useSetRunOfShowTemplateDefault, useUpdateRunOfShowTemplate } from "@/hooks/useRunOfShow";
import { showIdentityLabel } from "@/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const LIBRARY_NAME_MAX = 80;
export const TEMPLATE_DESCRIPTION_MAX = 280;
const NO_SHOW = "__none";

export interface ShowOption {
  id: string;
  program: string | null;
  sub_program: string | null;
}

/**
 * Edit a template: name, description and the show it is offered first for. Save updates the
 * name and description, then moves the default only when the show choice changed. Closes on
 * success; on error the hook has toasted and the dialog stays open with the draft.
 */
export function EditTemplateDialog({
  template,
  shows,
  onClose,
}: {
  template: RunOfShowTemplate;
  shows: ShowOption[];
  onClose: () => void;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  const update = useUpdateRunOfShowTemplate();
  const setDefault = useSetRunOfShowTemplateDefault();
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description ?? "");
  const [showId, setShowId] = useState(template.defaultShowId ?? NO_SHOW);
  const pending = update.isPending || setDefault.isPending;
  const trimmed = name.trim();
  const nameInvalid = trimmed.length === 0;

  const onSave = async () => {
    if (nameInvalid) return;
    const nextShow = showId === NO_SHOW ? null : showId;
    try {
      await update.mutateAsync({
        templateId: template.id,
        name: trimmed,
        description: description.trim() || null,
      });
      if (nextShow !== template.defaultShowId) {
        await setDefault.mutateAsync({ templateId: template.id, showId: nextShow });
      }
      toast.success(t("library.templates.saved"));
      onClose();
    } catch {
      // Toasted by the mutation hook; keep the dialog open with the draft.
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("library.templates.editTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{template.name}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ros-template-name">{t("library.nameLabel")}</Label>
            <Input
              id="ros-template-name"
              value={name}
              maxLength={LIBRARY_NAME_MAX}
              aria-invalid={nameInvalid}
              onChange={(e) => setName(e.target.value)}
            />
            {nameInvalid && (
              <p role="alert" className="m-0 text-control text-destructive">
                {t("library.templates.nameRequired")}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ros-template-description">
              {t("library.templates.descriptionLabel")}{" "}
              <span className="font-normal text-muted-foreground">{t("library.templates.descriptionOptional")}</span>
            </Label>
            <Textarea
              id="ros-template-description"
              value={description}
              maxLength={TEMPLATE_DESCRIPTION_MAX}
              rows={3}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ros-template-show">{t("library.templates.offerFirstFor")}</Label>
            <Select value={showId} onValueChange={setShowId}>
              <SelectTrigger id="ros-template-show">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SHOW}>{t("library.templates.noShow")}</SelectItem>
                {shows.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {showIdentityLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="m-0 text-control text-muted-foreground">{t("library.templates.offerFirstHint")}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              {t("library.cancel")}
            </Button>
            <Button type="submit" disabled={pending || nameInvalid}>
              {t("library.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
