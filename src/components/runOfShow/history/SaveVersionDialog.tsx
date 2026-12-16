import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSaveRunOfShowVersion } from '@/hooks/useRunOfShow';

/** Mirrors the label check in save_run_of_show_version: 1 to 80 characters. */
export const VERSION_LABEL_MAX = 80;

export type SaveVersionDialogProps = {
  sheetId: string;
  open: boolean;
  onClose: () => void;
};

/** Names the sheet as it is now and keeps it as a named version. */
export function SaveVersionDialog({ sheetId, open, onClose }: SaveVersionDialogProps) {
  const { t } = useTranslation('runOfShow');
  const save = useSaveRunOfShowVersion();
  const [name, setName] = useState('');
  const inputId = useId();
  const label = name.trim();

  // The name starts empty each time the dialog opens.
  const close = () => {
    setName('');
    onClose();
  };

  const submit = () => {
    if (label === '' || save.isPending) return;
    save.mutate(
      { sheetId, label },
      {
        onSuccess: () => {
          toast.success(t('history.saveDialog.done'));
          close();
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !save.isPending && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('history.saveDialog.title')}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={inputId}>{t('history.saveDialog.label')}</Label>
            <Input
              id={inputId}
              value={name}
              maxLength={VERSION_LABEL_MAX}
              placeholder={t('history.saveDialog.placeholder')}
              onChange={(e) => setName(e.target.value.slice(0, VERSION_LABEL_MAX))}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={close} disabled={save.isPending}>
              {t('history.saveDialog.cancel')}
            </Button>
            <Button type="submit" disabled={label === '' || save.isPending}>
              {t('history.saveDialog.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
