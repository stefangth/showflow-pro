import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Metric } from '@/components/ui/metric';
import { Textarea } from '@/components/ui/textarea';
import { useRunOfShowTemplates, useSaveRunOfShowTemplate } from '@/hooks/useRunOfShow';
import { formatDuration } from '@/lib/runOfShow/timing';

/** Mirrors the checks in save_run_of_show_template: name 1 to 80, description up to 280. */
export const TEMPLATE_NAME_MAX = 80;
export const TEMPLATE_DESCRIPTION_MAX = 280;

export type SaveTemplateDialogProps = {
  sheetId: string;
  orgId: string | null;
  /** The date's show. Without it the "offer first" choice is left out. */
  showId: string | null;
  showTitle: string;
  rowCount: number;
  totalSeconds: number;
  columnCount: number;
  open: boolean;
  onClose: () => void;
};

/** Saves the sheet's rows and columns as an org template (no artist links). */
export function SaveTemplateDialog({
  sheetId,
  orgId,
  showId,
  showTitle,
  rowCount,
  totalSeconds,
  columnCount,
  open,
  onClose,
}: SaveTemplateDialogProps) {
  const { t } = useTranslation('runOfShow');
  const save = useSaveRunOfShowTemplate();
  const templates = useRunOfShowTemplates(open ? orgId : null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // Null until the editor touches the box: the default follows whether the show has one.
  const [offerFirst, setOfferFirst] = useState<boolean | null>(null);
  const nameId = useId();
  const descriptionId = useId();
  const defaultId = useId();
  const trimmed = name.trim();

  const currentDefault = showId ? (templates.data ?? []).find((tpl) => tpl.defaultShowId === showId) ?? null : null;
  const checked = offerFirst ?? currentDefault === null;

  // Every field starts fresh each time the dialog opens.
  const close = () => {
    setName('');
    setDescription('');
    setOfferFirst(null);
    onClose();
  };

  const submit = () => {
    if (trimmed === '' || save.isPending) return;
    const desc = description.trim();
    save.mutate(
      { sheetId, name: trimmed, description: desc === '' ? null : desc, defaultForShow: !!showId && checked },
      {
        // Errors (name taken, limit reached) are toasted by the hook; the dialog stays open.
        onSuccess: () => {
          toast.success(t('templates.saved'));
          close();
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !save.isPending && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('templates.saveTitle')}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>{t('templates.nameLabel')}</Label>
            <Input
              id={nameId}
              value={name}
              maxLength={TEMPLATE_NAME_MAX}
              required
              onChange={(e) => setName(e.target.value.slice(0, TEMPLATE_NAME_MAX))}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor={descriptionId}>{t('templates.descriptionLabel')}</Label>
              <span className="text-xs text-muted-foreground">{t('templates.optional')}</span>
            </div>
            <Textarea
              id={descriptionId}
              value={description}
              maxLength={TEMPLATE_DESCRIPTION_MAX}
              rows={3}
              onChange={(e) => setDescription(e.target.value.slice(0, TEMPLATE_DESCRIPTION_MAX))}
            />
          </div>
          {showId && (
            <div className="flex items-start gap-2">
              <Checkbox
                id={defaultId}
                checked={checked}
                onCheckedChange={(v) => setOfferFirst(v === true)}
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <Label htmlFor={defaultId}>{t('templates.defaultLabel', { showTitle })}</Label>
                <p className="m-0 text-xs text-muted-foreground">
                  {currentDefault
                    ? t('templates.defaultReplaces', { name: currentDefault.name })
                    : t('templates.defaultHelp', { showTitle })}
                </p>
              </div>
            </div>
          )}
          <p className="m-0 text-xs text-muted-foreground" data-testid="save-template-summary">
            <Metric className="text-xs">{t('copy.rowCount', { count: rowCount })}</Metric>
            {' · '}
            <Metric className="text-xs">{formatDuration(totalSeconds)}</Metric>
            {' · '}
            <Metric className="text-xs">{t('templates.columnCount', { count: columnCount })}</Metric>
            {'. '}
            {t('templates.summaryNote')}
          </p>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={close} disabled={save.isPending}>
              {t('templates.cancel')}
            </Button>
            <Button type="submit" disabled={trimmed === '' || save.isPending}>
              {t('templates.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
