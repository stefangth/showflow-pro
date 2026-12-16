import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { RunOfShowSegment } from "@/data/runOfShow";
import { useRenameRunOfShowSegment } from "@/hooks/useRunOfShow";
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
import { LIBRARY_NAME_MAX } from "./EditTemplateDialog";

/** Rename a segment. Closes on success; on error the hook has toasted and the dialog stays open. */
export function RenameSegmentDialog({ segment, onClose }: { segment: RunOfShowSegment; onClose: () => void }) {
  const { t } = useTranslation("settingsRunOfShow");
  const rename = useRenameRunOfShowSegment();
  const [name, setName] = useState(segment.name);
  const trimmed = name.trim();
  const nameInvalid = trimmed.length === 0;

  const onSave = async () => {
    if (nameInvalid) return;
    try {
      await rename.mutateAsync({ segmentId: segment.id, name: trimmed });
      toast.success(t("library.segments.renamed"));
      onClose();
    } catch {
      // Toasted by the mutation hook; keep the dialog open with the draft.
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !rename.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("library.segments.renameTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{segment.name}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ros-segment-name">{t("library.nameLabel")}</Label>
            <Input
              id="ros-segment-name"
              value={name}
              maxLength={LIBRARY_NAME_MAX}
              aria-invalid={nameInvalid}
              onChange={(e) => setName(e.target.value)}
            />
            {nameInvalid && (
              <p role="alert" className="m-0 text-control text-destructive">
                {t("library.segments.nameRequired")}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={rename.isPending} onClick={onClose}>
              {t("library.cancel")}
            </Button>
            <Button type="submit" disabled={rename.isPending || nameInvalid}>
              {t("library.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
