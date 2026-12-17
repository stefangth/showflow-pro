import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Metric } from '@/components/ui/metric';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Token } from '@/components/ui/token';
import { runOfShowSharePath } from '@/config/app.config';
import type {
  CreatedRunOfShowShareLink,
  RunOfShowShareLink,
  RunOfShowShareLinkKind,
} from '@/data/runOfShow';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import {
  useCreateRunOfShowShareLink,
  useRevokeRunOfShowShareLink,
  useRunOfShowShareLinks,
} from '@/hooks/useRunOfShow';
import { allColumns, type DisplayColumn } from '@/lib/runOfShow/columns';
import {
  defaultLinkChoice,
  linkColumnCount,
  toggleLinkColumn,
} from '@/lib/runOfShow/linkColumns';
import { formatDateWithWeekday, parseDateOnly, toDateKey } from '@/lib/dates';
import { dateKeyIn, zoneCity } from '@/lib/timeZones';
import {
  defaultShareExpiryDay,
  PUBLIC_REVOKE_LAG_SECONDS,
  shareExpiryRange,
  type ShareExpiryOption,
} from '@/lib/runOfShow/publicView';
import { termLabel } from '@/i18n/terms';
import type { RunOfShowSheet } from '@/types';
import { ShareLinkColumnsDialog } from './ShareLinkColumnsDialog';
import { ShareLinkColumnsList } from './ShareLinkColumnsList';

/** Mirrors run_of_show_share_links_name_shape: at most 60 characters after trimming. */
const NAME_MAX = 60;

type SheetForShare = Pick<
  RunOfShowSheet,
  'id' | 'columns' | 'builtin_columns' | 'column_order'
>;

type Props = {
  /** The sheet being shared: its columns feed "What viewers see". */
  sheet: SheetForShare;
  /** The show date (YYYY-MM-DD); the default expiry is counted from it. */
  dateIso: string | null;
  /** The org's default "Links end" choice (Settings > Run of show > Share links). */
  expiryOption?: ShareExpiryOption;
  /** The date's zone (city, else workspace): links end at midnight there. */
  venueZone: string;
};

function linkUrl(token: string): string {
  return `${window.location.origin}${runOfShowSharePath(token)}`;
}

/** A link ends at 24:00 in the venue zone, so its last day is that zone's day one second earlier. */
function lastDay(expiresAt: string, zone: string): string {
  return dateKeyIn(zone, new Date(new Date(expiresAt).getTime() - 1000));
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
  sheet,
  dateIso,
  expiryOption = 'day_after',
  venueZone,
  sharingOn = true,
}: Props & { sharingOn?: boolean }) {
  const { t, i18n } = useTranslation('runOfShow');
  const [open, setOpen] = useState(false);
  if (!sharingOn) {
    return (
      <p
        className="m-0 text-control text-muted-foreground"
        data-testid="share-links-off"
      >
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
          sheet={sheet}
          dateIso={dateIso}
          expiryOption={expiryOption}
          venueZone={venueZone}
          moduleName={termLabel(
            'runOfShow',
            i18n.language?.startsWith('de') ? 'de' : 'en',
          )}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/**
 * Only a SHA-256 of each token is stored, so the full link exists once: in the create answer.
 * It lives in this dialog's state, keyed by link id, and is gone when the dialog closes.
 */
function ShareRunOfShowDialog({
  sheet,
  dateIso,
  expiryOption = 'day_after',
  venueZone,
  moduleName,
  onClose,
}: Props & { moduleName: string; onClose: () => void }) {
  const { t } = useTranslation('runOfShow');
  const links = useRunOfShowShareLinks(sheet.id);
  const create = useCreateRunOfShowShareLink();
  const revoke = useRevokeRunOfShowShareLink();
  const builtinLabels = useBuiltinColumnLabels();
  const all = useMemo(
    () => allColumns(sheet, builtinLabels, true),
    [sheet, builtinLabels],
  );
  // The window is fixed while the dialog is open; the edge validates again.
  const [now] = useState(() => new Date());
  const range = shareExpiryRange(now, venueZone);
  const defaultDay = defaultShareExpiryDay(
    dateIso,
    now,
    venueZone,
    expiryOption,
  );
  const [picked, setPicked] = useState<string | null>(null);
  const expiresOn = picked ?? defaultDay;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RunOfShowShareLinkKind>('sheet');
  const titleHidden = all.some((c) => c.key === 'title' && !c.visible);
  const [chosen, setChosen] = useState<string[]>(() => defaultLinkChoice(all));
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [freshId, setFreshId] = useState<string | null>(null);
  const [columnsFor, setColumnsFor] = useState<RunOfShowShareLink | null>(null);

  const createLink = (
    args: {
      expiresOn: string;
      name: string | null;
      kind: RunOfShowShareLinkKind;
      columns?: string[];
    },
    onCreated?: () => void,
  ) => {
    create.mutate(
      { sheetId: sheet.id, ...args },
      {
        onSuccess: async (link: CreatedRunOfShowShareLink) => {
          setTokens((prev) => ({ ...prev, [link.id]: link.token }));
          setFreshId(link.id);
          onCreated?.();
          const ok = await copyText(linkUrl(link.token));
          if (ok) toast.success(t('share.created'));
          else toast.warning(t('share.createdNotCopied'));
        },
      },
    );
  };

  const onCreate = () => {
    const base = { expiresOn, name: name.trim() || null };
    createLink(
      kind === 'timer' ? { ...base, kind } : { ...base, kind, columns: chosen },
      () => {
        setName('');
        setKind('sheet');
        setChosen(defaultLinkChoice(all));
      },
    );
  };

  /** Same name, columns and last day (the default day once that is out of range). Revokes nothing. */
  const onMakeNew = (link: RunOfShowShareLink) => {
    const day = lastDay(link.expiresAt, venueZone);
    const inRange = day >= range.min && day <= range.max;
    const base = { expiresOn: inRange ? day : defaultDay, name: link.name };
    createLink(
      link.kind === 'timer'
        ? { ...base, kind: 'timer' }
        : { ...base, kind: 'sheet', columns: link.columns },
    );
  };

  const onCopy = async (token: string) => {
    const ok = await copyText(linkUrl(token));
    if (ok) toast.success(t('share.copied'));
    else toast.error(t('share.copyFailed'));
  };

  const active = links.data ?? [];
  const freshToken = freshId ? tokens[freshId] : undefined;

  // While a link is being made the dialog stays open: its token arrives only once.
  return (
    <Dialog open onOpenChange={(o) => !o && !create.isPending && onClose()}>
      <DialogContent className="max-h-screen max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('share.title', { moduleName })}</DialogTitle>
          <DialogDescription>{t('share.description')}</DialogDescription>
        </DialogHeader>

        {freshToken ? (
          <div className="space-y-3" data-testid="share-copy-now">
            <div className="flex items-center gap-2">
              <Token className="min-w-0 flex-1 break-all text-control">
                {linkUrl(freshToken)}
              </Token>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void onCopy(freshToken)}
              >
                {t('share.copy')}
              </Button>
            </div>
            <p className="m-0 text-control text-foreground">
              {t('share.copyNow')}
            </p>
            <DialogFooter>
              <Button type="button" onClick={() => setFreshId(null)}>
                {t('share.done')}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <Eyebrow>{t('share.kindLabel')}</Eyebrow>
              <RadioGroupPrimitive.Root
                value={kind}
                onValueChange={(v) =>
                  setKind(v === 'timer' ? 'timer' : 'sheet')
                }
                aria-label={t('share.kindLabel')}
                className="grid grid-cols-2 gap-2"
              >
                {(['sheet', 'timer'] as const).map((k) => (
                  <RadioGroupPrimitive.Item
                    key={k}
                    value={k}
                    className="rounded-card border border-border bg-background p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-accent-500 data-[state=checked]:bg-accent-tint"
                  >
                    <span className="block text-body font-semibold text-foreground">
                      {t(k === 'timer' ? 'share.kindTimer' : 'share.kindSheet')}
                    </span>
                    <span className="mt-0.5 block text-control text-muted-foreground">
                      {t(
                        k === 'timer'
                          ? 'share.kindTimerHint'
                          : 'share.kindSheetHint',
                      )}
                    </span>
                  </RadioGroupPrimitive.Item>
                ))}
              </RadioGroupPrimitive.Root>
              {kind === 'timer' && (
                <div className="space-y-1" data-testid="share-timer-note">
                  <p className="m-0 text-control text-muted-foreground">
                    {t('share.timerNote')}
                  </p>
                  <p className="m-0 text-control text-muted-foreground">
                    {t(
                      titleHidden
                        ? 'share.timerShowsCountdownOnly'
                        : 'share.timerShows',
                    )}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="share-link-name" className="text-control">
                {t('share.name')}
              </Label>
              <Input
                id="share-link-name"
                value={name}
                maxLength={NAME_MAX}
                placeholder={t('share.namePlaceholder')}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Eyebrow>{t('share.expires')}</Eyebrow>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="share-expiry-trigger"
                    aria-label={t('share.expiresOn', {
                      dateLabel: formatDateWithWeekday(expiresOn),
                    })}
                  >
                    <Metric size="body">
                      {formatDateWithWeekday(expiresOn)}
                    </Metric>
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
              <p className="m-0 text-control text-muted-foreground">
                {t('share.expiresHint', { city: zoneCity(venueZone) })}
              </p>
            </div>

            {kind === 'sheet' && (
              <ShareLinkColumnsList
                all={all}
                chosen={chosen}
                onToggle={(key, on) =>
                  setChosen((c) => toggleLinkColumn(c, key, on))
                }
              />
            )}

            <div className="space-y-3">
              <p className="m-0 text-control text-foreground">
                {t('share.warning')}
              </p>
              <p className="m-0 text-control text-muted-foreground">
                {t('share.revokeNote', { seconds: PUBLIC_REVOKE_LAG_SECONDS })}
              </p>
            </div>

            <div className="space-y-2">
              <Eyebrow>{t('share.activeLinks')}</Eyebrow>
              {active.length === 0 ? (
                <p className="m-0 text-control text-muted-foreground">
                  {t('share.none')}
                </p>
              ) : (
                <ul className="m-0 list-none space-y-3 p-0">
                  {active.map((link) => (
                    <ShareLinkRow
                      key={link.id}
                      venueZone={venueZone}
                      link={link}
                      all={all}
                      token={tokens[link.id]}
                      busy={create.isPending}
                      revoking={revoke.isPending}
                      onCopy={(token) => void onCopy(token)}
                      onMakeNew={() => onMakeNew(link)}
                      onColumns={() => setColumnsFor(link)}
                      onRevoke={() =>
                        revoke.mutate(
                          { linkId: link.id },
                          {
                            onSuccess: () => toast.success(t('share.revoked')),
                          },
                        )
                      }
                    />
                  ))}
                </ul>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={create.isPending}
                onClick={onClose}
              >
                {t('share.cancel')}
              </Button>
              <Button
                type="button"
                disabled={create.isPending}
                onClick={onCreate}
              >
                {t(kind === 'timer' ? 'share.createTimer' : 'share.create')}
              </Button>
            </DialogFooter>
          </>
        )}

        {columnsFor && (
          <ShareLinkColumnsDialog
            link={columnsFor}
            all={all}
            dateLabel={formatDateWithWeekday(
              lastDay(columnsFor.expiresAt, venueZone),
            )}
            onClose={() => setColumnsFor(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "Expires Mon, 21/12/2026" with the date as a figure. */
function ExpiresText({ dateLabel }: { dateLabel: string }) {
  const { t } = useTranslation('runOfShow');
  const [before, after = ''] = t('share.expiresOn', {
    dateLabel: '\u0000',
  }).split('\u0000');
  return (
    <>
      {before}
      <Metric size="body">{dateLabel}</Metric>
      {after}
    </>
  );
}

function ShareLinkRow({
  link,
  all,
  token,
  busy,
  revoking,
  onCopy,
  onMakeNew,
  onColumns,
  onRevoke,
  venueZone,
}: {
  link: RunOfShowShareLink;
  all: DisplayColumn[];
  /** Present only for a link created while this dialog is open. */
  token: string | undefined;
  busy: boolean;
  revoking: boolean;
  onCopy: (token: string) => void;
  onMakeNew: () => void;
  onColumns: () => void;
  onRevoke: () => void;
  venueZone: string;
}) {
  const { t } = useTranslation('runOfShow');
  const dateLabel = formatDateWithWeekday(lastDay(link.expiresAt, venueZone));
  const { shown, total } = linkColumnCount(all, link.columns);
  const name = link.name;
  const isTimer = link.kind === 'timer';
  return (
    <li className="space-y-1" data-testid="share-link">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p
              className="m-0 truncate text-control font-medium text-foreground"
              data-testid="share-link-title"
            >
              {name ?? <ExpiresText dateLabel={dateLabel} />}
            </p>
            {isTimer && (
              <Badge variant="neutral" data-testid="share-link-timer-badge">
                {t('share.kindTimer')}
              </Badge>
            )}
          </div>
          <p
            className="m-0 text-control text-muted-foreground"
            data-testid="share-link-summary"
          >
            {isTimer ? (
              <ExpiresText dateLabel={dateLabel} />
            ) : (
              <Trans
                i18nKey="share.linkSummary"
                ns="runOfShow"
                count={total}
                values={{ shown, dateLabel }}
                components={{ m: <Metric size="body">{null}</Metric> }}
              />
            )}
          </p>
        </div>
        {token ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={
              name
                ? t('share.copyLabelNamed', { name })
                : t('share.copyLabel', { dateLabel })
            }
            onClick={() => onCopy(token)}
          >
            {t('share.copy')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={
              name
                ? t('share.makeNewLabelNamed', { name })
                : t('share.makeNewLabel', { dateLabel })
            }
            onClick={onMakeNew}
          >
            {t('share.makeNew')}
          </Button>
        )}
        {!isTimer && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={
              name
                ? t('share.columnsLabelNamed', { name })
                : t('share.columnsLabel', { dateLabel })
            }
            onClick={onColumns}
          >
            {t('share.columns')}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={revoking}
          aria-label={
            name
              ? t('share.revokeLabelNamed', { name })
              : t('share.revokeLabel', { dateLabel })
          }
          onClick={onRevoke}
        >
          {t('share.revoke')}
        </Button>
      </div>
      {!token && (
        <p className="m-0 text-control text-muted-foreground">
          {t('share.notCopyable')}
        </p>
      )}
    </li>
  );
}
