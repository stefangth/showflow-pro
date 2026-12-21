import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, MoreHorizontal, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Metric } from '@/components/ui/metric';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RadioCardItem, RadioGroup } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Token } from '@/components/ui/token';
import { runOfShowSharePath } from '@/config/app.config';
import type { CreatedRunOfShowShareLink, RunOfShowShareLink, RunOfShowShareLinkKind } from '@/data/runOfShow';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import {
  useCreateRunOfShowShareLink,
  useRevokeRunOfShowShareLink,
  useRunOfShowShareLinks,
} from '@/hooks/useRunOfShow';
import { allColumns } from '@/lib/runOfShow/columns';
import { cn } from '@/lib/utils';
import { defaultLinkChoice, toggleLinkColumn } from '@/lib/runOfShow/linkColumns';
import { formatDateWithWeekday, parseDateOnly, toDateKey } from '@/lib/dates';
import { dateKeyIn, zoneCity } from '@/lib/timeZones';
import {
  defaultShareExpiryDay,
  PUBLIC_REVOKE_LAG_SECONDS,
  shareExpiryRange,
  type ShareExpiryOption,
} from '@/lib/runOfShow/publicView';
import { termLabel } from '@/i18n/terms';
import { useOrgKind } from '@/hooks/useOrgKind';
import type { RunOfShowSheet } from '@/types';
import { ShareLinkColumnsDialog } from './ShareLinkColumnsDialog';
import { ShareLinkColumnsList } from './ShareLinkColumnsList';


/** Mirrors run_of_show_share_links_name_shape: at most 60 characters after trimming. */
const NAME_MAX = 60;

type SheetForShare = Pick<RunOfShowSheet, 'id' | 'columns' | 'builtin_columns' | 'column_order'>;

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
  const orgKind = useOrgKind();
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
          sheet={sheet}
          dateIso={dateIso}
          expiryOption={expiryOption}
          venueZone={venueZone}
          moduleName={termLabel('runOfShow', i18n.language?.startsWith('de') ? 'de' : 'en', orgKind)}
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
  const all = useMemo(() => allColumns(sheet, builtinLabels, true), [sheet, builtinLabels]);
  // The window is fixed while the dialog is open; the edge validates again.
  const [now] = useState(() => new Date());
  const range = shareExpiryRange(now, venueZone);
  const defaultDay = defaultShareExpiryDay(dateIso, now, venueZone, expiryOption);
  const [picked, setPicked] = useState<string | null>(null);
  const expiresOn = picked ?? defaultDay;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RunOfShowShareLinkKind>('sheet');
  const titleHidden = all.some((c) => c.key === 'title' && !c.visible);
  const [chosen, setChosen] = useState<string[]>(() => defaultLinkChoice(all));
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [freshId, setFreshId] = useState<string | null>(null);
  const [columnsFor, setColumnsFor] = useState<RunOfShowShareLink | null>(null);
  /** What the link just created is, for its summary before the list has caught up. */
  const [freshKind, setFreshKind] = useState<RunOfShowShareLinkKind>('sheet');
  /** The link whose url is on the clipboard: its Copy button reads Copied. */
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [linksOpen, setLinksOpen] = useState(false);

  const createLink = (
    args: { expiresOn: string; name: string | null; kind: RunOfShowShareLinkKind; columns?: string[] },
    onCreated?: () => void,
  ) => {
    create.mutate(
      { sheetId: sheet.id, ...args },
      {
        onSuccess: async (link: CreatedRunOfShowShareLink) => {
          setTokens((prev) => ({ ...prev, [link.id]: link.token }));
          setFreshId(link.id);
          setFreshKind(args.kind);
          onCreated?.();
          const ok = await copyText(linkUrl(link.token));
          setCopiedId(ok ? link.id : null);
          if (ok) toast.success(t('share.created'));
          else toast.warning(t('share.createdNotCopied'));
        },
      },
    );
  };

  const onCreate = () => {
    const base = { expiresOn, name: name.trim() || null };
    createLink(kind === 'timer' ? { ...base, kind } : { ...base, kind, columns: chosen }, () => {
      setName('');
      setKind('sheet');
      setChosen(defaultLinkChoice(all));
    });
  };

  /** Same name, columns and last day (the default day once that is out of range). Revokes nothing. */
  const onMakeNew = (link: RunOfShowShareLink) => {
    const day = lastDay(link.expiresAt, venueZone);
    const inRange = day >= range.min && day <= range.max;
    const base = { expiresOn: inRange ? day : defaultDay, name: link.name };
    createLink(link.kind === 'timer' ? { ...base, kind: 'timer' } : { ...base, kind: 'sheet', columns: link.columns });
  };

  const onCopy = async (id: string, token: string) => {
    const ok = await copyText(linkUrl(token));
    setCopiedId(ok ? id : null);
    if (ok) toast.success(t('share.copied'));
    else toast.error(t('share.copyFailed'));
  };

  const active = links.data ?? [];
  const freshToken = freshId ? tokens[freshId] : undefined;

  const kindLabel = (k: RunOfShowShareLinkKind) => t(k === 'timer' ? 'share.kindTimer' : 'share.kindSheet');
  const freshLink = freshId ? active.find((l) => l.id === freshId) : undefined;
  const linkList = (
    <ul className="m-0 list-none p-0" data-testid="share-links">
      {active.map((link) => (
        <ShareLinkRow
          key={link.id}
          venueZone={venueZone}
          link={link}
          token={tokens[link.id]}
          fresh={link.id === freshId}
          busy={create.isPending}
          revoking={revoke.isPending}
          onCopy={(token) => void onCopy(link.id, token)}
          onMakeNew={() => onMakeNew(link)}
          onColumns={() => setColumnsFor(link)}
          onRevoke={() =>
            revoke.mutate(
              { linkId: link.id },
              {
                onSuccess: () => {
                  toast.success(t('share.revoked'));
                  // A revoked new link is dead: leave Link ready rather than offer its url.
                  if (link.id === freshId) setFreshId(null);
                },
              },
            )
          }
        />
      ))}
    </ul>
  );

  // While a link is being made the dialog stays open: its token arrives only once. Header and
  // footer stay put; only the body scrolls, so Create and Done never scroll away.
  return (
    <Dialog open onOpenChange={(o) => !o && !create.isPending && onClose()}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col gap-0 overflow-hidden p-0">
        {freshToken ? (
          <>
            <DialogHeader className="border-b border-border px-6 pb-4 pt-6">
              <DialogTitle>{t('share.readyTitle')}</DialogTitle>
              <DialogDescription data-testid="share-ready-summary">
                {freshSummary(freshLink, freshKind, venueZone, kindLabel, t)}
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4" data-testid="share-copy-now">
              <div className="flex items-center gap-2">
                <div className="flex h-10 min-w-0 flex-1 items-center rounded-field border border-border bg-well-tint px-3">
                  <Token className="truncate text-control">{linkUrl(freshToken)}</Token>
                </div>
                <Button type="button" className="h-10" onClick={() => freshId && void onCopy(freshId, freshToken)}>
                  {copiedId === freshId ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {t('share.copiedShort')}
                    </>
                  ) : (
                    t('share.copy')
                  )}
                </Button>
              </div>
              <p className="m-0 text-control text-muted-foreground">{t('share.readyNote')}</p>
              {active.length > 0 && (
                <div>
                  <Eyebrow className="mb-1.5 block">
                    {t('share.activeLinks')} · <Metric>{active.length}</Metric>
                  </Eyebrow>
                  {linkList}
                </div>
              )}
            </div>
            <DialogFooter className="gap-2 border-t border-border px-6 py-4">
              <Button type="button" variant="secondary" className="sm:mr-auto" onClick={() => setFreshId(null)}>
                {t('share.makeAnother')}
              </Button>
              <Button type="button" onClick={onClose}>
                {t('share.done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader className="border-b border-border px-6 pb-4 pt-6">
              <DialogTitle>{t('share.title', { moduleName })}</DialogTitle>
              <DialogDescription>{t('share.description')}</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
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
                <Eyebrow>{t('share.kindLabel')}</Eyebrow>
                <RadioGroup
                  value={kind}
                  onValueChange={(v) => setKind(v === 'timer' ? 'timer' : 'sheet')}
                  aria-label={t('share.kindLabel')}
                  className="grid-cols-2"
                >
                  {(['sheet', 'timer'] as const).map((k) => (
                    <RadioCardItem key={k} value={k}>
                      <span className="block text-body font-semibold text-foreground">{kindLabel(k)}</span>
                      <span className="mt-0.5 block text-control text-muted-foreground">
                        {t(k === 'timer' ? 'share.kindTimerHint' : 'share.kindSheetHint')}
                      </span>
                    </RadioCardItem>
                  ))}
                </RadioGroup>
              </div>

              <div className="space-y-2">
                <Label className="text-control" asChild>
                  <span>{t('share.expires')}</span>
                </Label>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
                  <span className="text-control text-muted-foreground">{t('share.expiresHint', { city: zoneCity(venueZone) })}</span>
                </div>
              </div>

              {kind === 'sheet' && (
                <ShareLinkColumnsList
                  all={all}
                  chosen={chosen}
                  onToggle={(key, on) => setChosen((c) => toggleLinkColumn(c, key, on))}
                />
              )}

              <div className="space-y-1 rounded-card bg-well-tint px-3.5 py-3 text-control text-muted-foreground" data-testid="share-who-sees">
                <p className="m-0">
                  <span className="font-semibold text-foreground">{t('share.whoSees')}</span>{' '}
                  {kind === 'timer'
                    ? t(titleHidden ? 'share.timerShowsCountdownOnly' : 'share.timerWarning')
                    : t('share.warning')}
                </p>
                <p className="m-0">{t('share.revokeNote', { seconds: PUBLIC_REVOKE_LAG_SECONDS })}</p>
              </div>

              <Collapsible open={linksOpen} onOpenChange={setLinksOpen}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex h-10 w-full items-center justify-between rounded-control border border-border bg-card px-3 text-control font-medium text-foreground hover:bg-hover-tint"
                  >
                    <span>
                      {t('share.activeLinks')}
                      {links.data && (
                        <span className="font-normal text-muted-foreground">
                          {' · '}
                          <Metric size="body">{active.length}</Metric>
                        </span>
                      )}
                    </span>
                    <ChevronDown className={cn('h-4 w-4 transition-transform', linksOpen && 'rotate-180')} aria-hidden="true" />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-1">
                  {links.isLoading ? (
                    <Skeleton className="h-10 w-full" data-testid="share-links-loading" />
                  ) : links.isError ? (
                    <p className="m-0 py-2 text-control text-destructive">{t('share.loadError')}</p>
                  ) : active.length === 0 ? (
                    <p className="m-0 py-2 text-control text-muted-foreground">{t('share.none')}</p>
                  ) : (
                    linkList
                  )}
                </CollapsibleContent>
              </Collapsible>
            </div>

            <DialogFooter className="gap-2 border-t border-border px-6 py-4">
              <Button type="button" variant="secondary" disabled={create.isPending} onClick={onClose}>
                {t('share.cancel')}
              </Button>
              <Button type="button" disabled={create.isPending} onClick={onCreate}>
                {t(kind === 'timer' ? 'share.createTimer' : 'share.create')}
              </Button>
            </DialogFooter>
          </>
        )}

        {columnsFor && (
          <ShareLinkColumnsDialog
            link={columnsFor}
            all={all}
            dateLabel={formatDateWithWeekday(lastDay(columnsFor.expiresAt, venueZone))}
            onClose={() => setColumnsFor(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Stage manager timer · Timer · until Fri, 25/12/2026" under Link ready. The list may not have
 * the new link yet, so the kind falls back to what was just created and the day is left out.
 */
function freshSummary(
  link: RunOfShowShareLink | undefined,
  kind: RunOfShowShareLinkKind,
  venueZone: string,
  kindLabel: (k: RunOfShowShareLinkKind) => string,
  t: (key: 'share.until', opts: { dateLabel: string }) => string,
): string {
  if (!link) return kindLabel(kind);
  const until = t('share.until', { dateLabel: formatDateWithWeekday(lastDay(link.expiresAt, venueZone)) });
  return [link.name, kindLabel(link.kind), until].filter(Boolean).join(' · ');
}

/** "Expires Mon, 21/12/2026" with the date as a figure. */
function ExpiresText({ dateLabel }: { dateLabel: string }) {
  const { t } = useTranslation('runOfShow');
  const [before, after = ''] = t('share.expiresOn', { dateLabel: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <Metric size="body">{dateLabel}</Metric>
      {after}
    </>
  );
}

/** One active link on one line: name, kind, last day, and a ··· menu with its actions. */
function ShareLinkRow({
  link,
  token,
  fresh,
  busy,
  revoking,
  onCopy,
  onMakeNew,
  onColumns,
  onRevoke,
  venueZone,
}: {
  link: RunOfShowShareLink;
  /** Present only for a link created while this dialog is open. */
  token: string | undefined;
  /** The link just created: set in bold. */
  fresh: boolean;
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
  const isTimer = link.kind === 'timer';
  const name = link.name;
  return (
    <li
      className="grid h-11 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2.5 border-b border-border text-control last:border-b-0"
      data-testid="share-link"
    >
      <span className={cn('truncate text-foreground', fresh ? 'font-semibold' : 'font-normal')} data-testid="share-link-title">
        {name ?? <ExpiresText dateLabel={dateLabel} />}
      </span>
      <Badge
        variant={isTimer ? 'accent' : 'neutral'}
        data-testid={isTimer ? 'share-link-timer-badge' : 'share-link-kind'}
      >
        {t(isTimer ? 'share.kindTimer' : 'share.kindSheet')}
      </Badge>
      <span className="whitespace-nowrap text-muted-foreground" data-testid="share-link-summary">
        {name ? <UntilText dateLabel={dateLabel} /> : null}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-control text-muted-foreground"
            aria-label={name ? t('share.actionsLabelNamed', { name }) : t('share.actionsLabel', { dateLabel })}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {token && <DropdownMenuItem onSelect={() => onCopy(token)}>{t('share.copy')}</DropdownMenuItem>}
          {!isTimer && <DropdownMenuItem onSelect={onColumns}>{t('share.columns')}</DropdownMenuItem>}
          {!token && (
            <DropdownMenuItem disabled={busy} onSelect={onMakeNew}>
              {t('share.makeNew')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive" disabled={revoking} onSelect={onRevoke}>
            {t('share.revoke')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** "until Fri, 25/12/2026" with the date as a figure. */
function UntilText({ dateLabel }: { dateLabel: string }) {
  const { t } = useTranslation('runOfShow');
  const [before, after = ''] = t('share.until', { dateLabel: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <Metric size="body">{dateLabel}</Metric>
      {after}
    </>
  );
}
