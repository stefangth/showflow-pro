import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Metric } from '@/components/ui/metric';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { LiveRpcResult } from '@/data/runOfShowLive';
import type { LiveAction } from '@/hooks/useRunOfShowLive';
import { formatDateWithWeekday } from '@/lib/dates';
import { dateKeyIn } from '@/lib/timeZones';

type Props = {
  dateIso: string;
  session: 1 | 2 | 3 | null;
  hasCallableRows: boolean;
  act: (a: LiveAction) => Promise<LiveRpcResult | null>;
  pending: boolean;
  /** The date's zone (city, else workspace): "show day" is read on its calendar. */
  venueZone: string;
  now?: () => Date;
};

const DATE_MARK = '\u0000';

/**
 * Go live. On the show day (in the date's venue zone) it starts straight away and keeps the times. On any
 * other day it asks first: a rehearsal, whose times are not kept unless the box is unchecked.
 * The dialog also closes on already_live and on any refusal; visible refusals are not this
 * component's job.
 */
export function GoLiveButton({ dateIso, venueZone, session, hasCallableRows, act, pending, now = () => new Date() }: Props) {
  const { t } = useTranslation('runOfShow');
  const [open, setOpen] = useState(false);
  const [dontKeep, setDontKeep] = useState(true);

  const start = async (keepTimes: boolean) => {
    await act({ kind: 'start', session, keepTimes });
    setOpen(false);
  };

  const onClick = () => {
    if (dateKeyIn(venueZone, now()) === dateIso) {
      void start(true);
      return;
    }
    setDontKeep(true);
    setOpen(true);
  };

  const [before, after = ''] = t('live.rehearsal.body', { date: DATE_MARK }).split(DATE_MARK);

  return (
    <>
      <Button variant="default" size="sm" onClick={onClick} disabled={!hasCallableRows || pending}>
        <Play className="size-4" aria-hidden="true" />
        {t('live.goLive')}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('live.rehearsal.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {before}
              <Metric size="body">{formatDateWithWeekday(dateIso)}</Metric>
              {after}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-center gap-2">
            <Checkbox id="live-dont-keep" checked={dontKeep} onCheckedChange={(v) => setDontKeep(v === true)} />
            <Label htmlFor="live-dont-keep">{t('live.rehearsal.dontKeep')}</Label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('live.cancel')}</AlertDialogCancel>
            {/* A plain Button: AlertDialogAction closes on click, but we close after the call resolves. */}
            <Button onClick={() => void start(!dontKeep)} disabled={pending}>
              {t('live.rehearsal.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
