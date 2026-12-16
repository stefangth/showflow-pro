import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { RunOfShowShareLink } from '@/data/runOfShow';
import { useUpdateRunOfShowShareLink } from '@/hooks/useRunOfShow';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import { toggleLinkColumn } from '@/lib/runOfShow/linkColumns';
import { PUBLIC_REVOKE_LAG_SECONDS } from '@/lib/runOfShow/publicView';
import { ShareLinkColumnsList } from './ShareLinkColumnsList';

type Props = {
  link: RunOfShowShareLink;
  all: DisplayColumn[];
  /** The link's last day, already formatted (the title of an unnamed link). */
  dateLabel: string;
  onClose: () => void;
};

function sameKeys(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((k) => b.includes(k));
}

/** Changes which columns a live link shows. The name and the expiry stay as they are. */
export function ShareLinkColumnsDialog({ link, all, dateLabel, onClose }: Props) {
  const { t } = useTranslation('runOfShow');
  const update = useUpdateRunOfShowShareLink();
  const [chosen, setChosen] = useState<string[]>(link.columns);
  const changed = !sameKeys(chosen, link.columns);

  const onSave = () => {
    update.mutate(
      { linkId: link.id, columns: chosen },
      {
        onSuccess: () => {
          toast.success(t('share.columnsSaved'));
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{link.name ?? t('share.columnsTitleUnnamed', { dateLabel })}</DialogTitle>
          <DialogDescription>{t('share.columnsLag', { seconds: PUBLIC_REVOKE_LAG_SECONDS })}</DialogDescription>
        </DialogHeader>
        <ShareLinkColumnsList
          all={all}
          chosen={chosen}
          onToggle={(key, on) => setChosen((c) => toggleLinkColumn(c, key, on))}
        />
        <DialogFooter className="gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('share.cancel')}
          </Button>
          <Button type="button" disabled={!changed || update.isPending} onClick={onSave}>
            {t('share.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
