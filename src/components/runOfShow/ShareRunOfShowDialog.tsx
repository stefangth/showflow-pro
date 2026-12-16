import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Metric } from '@/components/ui/metric';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Token } from '@/components/ui/token';
import { runOfShowSharePath } from '@/config/app.config';
import type { RunOfShowShareLink } from '@/data/runOfShow';
import {
  useCreateRunOfShowShareLink,
  useRevokeRunOfShowShareLink,
  useRunOfShowShareLinks,
} from '@/hooks/useRunOfShow';
import { berlinDateKey, formatDateWithWeekday, parseDateOnly, toDateKey } from '@/lib/dates';
import {
  defaultShareExpiryDay,
  PUBLIC_REVOKE_LAG_SECONDS,
  shareExpiryRange,
  type ShareExpiryOption,
} from '@/lib/runOfShow/publicView';
import { termLabel } from '@/i18n/terms';

type Props = {
  sheetId: string;
  /** The show date (YYYY-MM-DD); the default expiry is counted from it. */
  dateIso: string | null;
  /** The org's default "Links end" choice (Settings > Run of show > Share links). */
  expiryOption?: ShareExpiryOption;
};

function linkUrl(token: string): string {
  return `${window.location.origin}${runOfShowSharePath(token)}`;
}

/** A link ends at 24:00 Berlin, so its last day is the Berlin day one second earlier. */
function lastDay(expiresAt: string): string {
  return berlinDateKey(new Date(new Date(expiresAt).getTime() - 1000));
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The Share button and its dialog. Render it for editors with a sheet only. While the org has
 * share links switched off in Settings, a short hint stands where the button would be.
 */
export function ShareRunOfShowButton({
  sheetId,
  dateIso,
  expiryOption = 'day_after',
  sharingOn = true,
}: Props & { sharingOn?: boolean }) {
  const { t, i18n } = useTranslation('runOfShow');
  const [open, setOpen] = useState(false);
  if (!sharingOn) {
    return (
      <p className="m-0 text-control text-muted-foreground" data-testid="share-links-off">
        {t('share.offHint')}
      </p>
    );
  }
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Share2 className="h-4 w-4" aria-hidden="true" />
        {t('share.button')}
      </Button>
      {open && (
        <ShareRunOfShowDialog
          sheetId={sheetId}
          dateIso={dateIso}
          expiryOption={expiryOption}
          moduleName={termLabel('runOfShow', i18n.language?.startsWith('de') ? 'de' : 'en')}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ShareRunOfShowDialog({
  sheetId,
  dateIso,
  expiryOption = 'day_after',
  moduleName,
  onClose,
}: Props & { moduleName: string; onClose: () => void }) {
  const { t } = useTranslation('runOfShow');
  const links = useRunOfShowShareLinks(sheetId);
  const create = useCreateRunOfShowShareLink();
  const revoke = useRevokeRunOfShowShareLink();
  // The window is fixed while the dialog is open; the edge validates again.
  const [now] = useState(() => new Date());
  const range = shareExpiryRange(now);
  const [picked, setPicked] = useState<string | null>(null);
  const expiresOn = picked ?? defaultShareExpiryDay(dateIso, now, expiryOption);

  const onCreate = () => {
    create.mutate(
      { sheetId, expiresOn },
      {
        onSuccess: async (link) => {
          const ok = await copyText(linkUrl(link.token));
          if (ok) toast.success(t('share.created'));
          else toast.warning(t('share.createdNotCopied'));
        },
      },
    );
  };

  const onCopy = async (link: RunOfShowShareLink) => {
    const ok = await copyText(linkUrl(link.token));
    if (ok) toast.success(t('share.copied'));
    else toast.error(t('share.copyFailed'));
  };

  const active = links.data ?? [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('share.title', { moduleName })}</DialogTitle>
          <DialogDescription>{t('share.description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <p className="m-0 text-control text-foreground">{t('share.warning')}</p>
          <p className="m-0 text-control text-muted-foreground">
            {t('share.revokeNote', { seconds: PUBLIC_REVOKE_LAG_SECONDS })}
          </p>
        </div>

        <div className="space-y-2">
          <Eyebrow>{t('share.expires')}</Eyebrow>
          <div className="flex flex-wrap items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="share-expiry-trigger"
                  aria-label={t('share.expiresOn', { dateLabel: formatDateWithWeekday(expiresOn) })}
                >
                  <Metric size="body">{formatDateWithWeekday(expiresOn)}</Metric>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  weekStartsOn={1}
                  selected={parseDateOnly(expiresOn)}
                  defaultMonth={parseDateOnly(expiresOn)}
                  disabled={(d) => {
                    const key = toDateKey(d);
                    return key < range.min || key > range.max;
                  }}
                  onSelect={(d) => d && setPicked(toDateKey(d))}
                />
              </PopoverContent>
            </Popover>
            <Button type="button" disabled={create.isPending} onClick={onCreate}>
              {t('share.create')}
            </Button>
          </div>
          <p className="m-0 text-control text-muted-foreground">{t('share.expiresHint')}</p>
        </div>

        <div className="space-y-2">
          <Eyebrow>{t('share.activeLinks')}</Eyebrow>
          {active.length === 0 ? (
            <p className="m-0 text-control text-muted-foreground">{t('share.none')}</p>
          ) : (
            <ul className="m-0 list-none space-y-2 p-0">
              {active.map((link) => {
                const dateLabel = formatDateWithWeekday(lastDay(link.expiresAt));
                return (
                  <li key={link.id} className="flex flex-wrap items-center gap-2" data-testid="share-link">
                    <div className="min-w-0 flex-1">
                      <Token className="block truncate text-control">{linkUrl(link.token)}</Token>
                      <span className="text-control text-muted-foreground">
                        {t('share.expiresOn', { dateLabel })}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={t('share.copyLabel', { dateLabel })}
                      onClick={() => void onCopy(link)}
                    >
                      {t('share.copy')}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={revoke.isPending}
                      aria-label={t('share.revokeLabel', { dateLabel })}
                      onClick={() =>
                        revoke.mutate({ linkId: link.id }, { onSuccess: () => toast.success(t('share.revoked')) })
                      }
                    >
                      {t('share.revoke')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
