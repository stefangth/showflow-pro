import { useEffect, useMemo, useState } from 'react';
import { useWorkspaceZone } from "@/hooks/useWorkspaceZone";
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import {
  bulkConfirmSoftBooked,
  bulkDeclineSoftBooked,
  dryRunOfferTier,
  extendOfferExpiry,
  fetchBookingCountsByDate,
  fetchSoftBookedIdsForDate,
  notifyCast as notifyCastRequest,
} from '@/data/bookings';
import { fetchShowDatesList } from '@/data/showDates';
import { useAuth } from '@/features/auth/AuthContext';
import { Input } from '@/components/ui/input';
import { pagerPosition } from '@/lib/bookingCockpit';
import { ChevronDown, Search } from 'lucide-react';
import { parseISO } from 'date-fns';
import type { TimeframeValue } from '@/components/filters/TimeframeFilter';
import { SortControl, type SortValue } from '@/components/filters/SortControl';
import { applySort, inTimeframe } from '@/components/filters/filterUtils';
import { FilterChipsBar } from '@/components/filters/FilterChipsBar';
import { ArtistBookingsView } from '@/components/bookings/ArtistBookingsView';
import { FirstOfferCard } from '@/components/bookings/setup/FirstOfferCard';
import { ShowDateDetailSheet } from '@/components/shows/ShowDateDetailSheet';
import type { CockpitTab } from '@/components/shows/date/CockpitHeader';
import { ShowDateFormDialog } from '@/components/shows/ShowDateFormDialog';
import { NewOrderWizard } from '@/components/hireOrders/NewOrderWizard';
import { HireOrderReadyBanner } from '@/components/hireOrders/HireOrderReadyBanner';
import { useDatesReadyForHireOrder, useHireOrderAction } from '@/hooks/useHireOrders';
import { useFeature } from '@/hooks/useEntitlements';
import { useCan, useResolvedCapabilities } from '@/hooks/useCapabilities';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useDatesSource } from '@/hooks/useDatesSource';
import { useAirtableDatesReady } from '@/hooks/useAirtableDatesReady';
import { useSheetImport } from '@/hooks/useSheetImport';
import { showSlots } from '@/lib/settings';
import { formatDateWithWeekday, parseDateOnly } from '@/lib/dates';
import { useEditorConfig } from '@/features/editor/EditorContext';
import { compareCustomValues, customFilterMatches, type CustomFilterState } from '@/lib/customFields';
import { PageMini } from '@/components/minis/PageMini';
import { FinishSetupLink } from '@/components/getRunning/v3/FinishSetupLink';
import { stepsForRoute } from '@/lib/getRunning/stepFeature';
import { ROUTES, runOfShowPath } from '@/config/app.config';
import { CalendarSurface } from '@/components/calendar/surface/CalendarSurface';
import type { NeedsYouReceipt, NeedsYouReceiptKind } from '@/components/calendar/surface/NeedsYouLens';
import { toProducerEntries } from '@/lib/calendar/producerData';
import { buildNeedsYouQueue, needsYouCandidateDateIds } from '@/lib/calendar/needsYou';
import { COVERING_REFETCH_MS } from '@/lib/calendar/slots';
import { useBookingsWithArtist } from '@/hooks/useBookingsWithArtist';
import { useRunOfShowSummaries } from '@/hooks/useRunOfShow';
import { summariesById, type RunOfShowCardContext } from '@/lib/calendar/runOfShowAction';

type ShowRef = {
  id: string;
  program: string | null;
  sub_program: string | null;
  status: 'active' | 'archived' | 'draft';
  main_cast_slots: number | null;
  understudy_slots: number | null;
};

type CityRef = { id: string; name: string } | null;

type ShowDateRow = {
  id: string;
  date: string;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  venue: string | null;
  status: 'open' | 'partially_filled' | 'fully_filled' | 'cancelled';
  notes: string | null;
  cancellation_reason: string | null;
  city_id: string | null;
  show_id: string;
  custom: Record<string, unknown> | null;
  show: ShowRef;
  city: CityRef;
};

type ShowDateStatus = 'open' | 'partially_filled' | 'fully_filled' | 'cancelled';
/** UI-only status: 'unconfigured' is rendered client-side when the show's (program, sub_program) has no slot config. */
type DisplayStatus = ShowDateStatus | 'unconfigured';

export default function ShowsBookingsPage() {
  const { hasRole } = useAuth();
  // hasRole respects viewAsRole simulation, so an admin viewing-as-artist gets ArtistShowsBookings
  if (hasRole('artist') && !hasRole('producer') && !hasRole('admin')) {
    return <ArtistShowsBookings />;
  }
  return <ProducerShowsBookings />;
}

function ArtistShowsBookings() {
  const bookingOn = useFeature('booking_flow');
  return (
    <div className="space-y-6">
      {bookingOn && <FirstOfferCard />}
      <ArtistBookingsView />
    </div>
  );
}

function ProducerShowsBookings() {
  const { t, i18n } = useTranslation('bookings');
  const STATUS_LABEL: Record<DisplayStatus, string> = useMemo(() => ({
    open: t('status.open'),
    partially_filled: t('status.partiallyFilled'),
    fully_filled: t('status.fullyFilled'),
    cancelled: t('status.cancelled'),
    unconfigured: t('status.unconfigured'),
    // `t`'s identity is not a reliable recompute signal on its own across every
    // react-i18next config (keyPrefix/bindI18n variations); `i18n.language`
    // guarantees this recomputes on every real language change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [t, i18n.language]);
  // Options for the FilterChipsBar's status picker — same five values the old
  // always-visible Select rendered, just shaped as {value,label} pairs.
  const STATUS_OPTIONS = useMemo(() => ([
    { value: 'open' as DisplayStatus, label: STATUS_LABEL.open },
    { value: 'partially_filled' as DisplayStatus, label: STATUS_LABEL.partially_filled },
    { value: 'fully_filled' as DisplayStatus, label: STATUS_LABEL.fully_filled },
    { value: 'cancelled' as DisplayStatus, label: STATUS_LABEL.cancelled },
    { value: 'unconfigured' as DisplayStatus, label: STATUS_LABEL.unconfigured },
  ]), [STATUS_LABEL]);
  const { getCustomFieldDefs } = useEditorConfig();
  const customDefs = useMemo(() => getCustomFieldDefs('show_dates'), [getCustomFieldDefs]);
  const filterableDefs = useMemo(() => customDefs.filter(d => d.filterable), [customDefs]);
  const sortableDefs = useMemo(() => customDefs.filter(d => d.sortable), [customDefs]);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [programs, setPrograms] = useState<string[]>([]);
  // No default bound: the calendar surface's own PeriodNavigator already owns
  // the visible window (Month/Agenda lens), so pre-filtering to "Upcoming"
  // here double-windowed the calendar — navigating to a past/future month
  // showed nothing because this filter had already dropped those dates.
  // `timeframe` still exists for the `?from=/?to=` deep-link effect below.
  const [timeframe, setTimeframe] = useState<TimeframeValue>({ from: null, to: null });
  const [statusFilter, setStatusFilter] = useState<'all' | DisplayStatus>('all');
  type ProducerSort = SortValue | `custom:${string}`;
  const [sort, setSort] = useState<ProducerSort>('chrono_asc');
  const isCustomSort = (s: ProducerSort): s is `custom:${string}` => s.startsWith('custom:');
  const sortExtraOptions = sortableDefs.flatMap(d => ([
    { value: `custom:${d.key}:asc` as ProducerSort, label: t('producer.sortAsc', { label: d.label }) },
    { value: `custom:${d.key}:desc` as ProducerSort, label: t('producer.sortDesc', { label: d.label }) },
  ]));
  const [customFilters, setCustomFilters] = useState<Record<string, CustomFilterState>>({});
  const [lens, setLens] = useState<'needs-you' | 'month' | 'week' | 'season' | 'agenda'>('needs-you');
  const [activeShowDateId, setActiveShowDateId] = useState<string | null>(null);
  // Which tab the sheet should land on for the date about to open — reset on
  // every open so a stale "Open casting" request can't leak into a later
  // plain "Open date" for a different date.
  const [sheetInitialTab, setSheetInitialTab] = useState<CockpitTab | undefined>(undefined);
  const openShowDate = (id: string) => { setSheetInitialTab(undefined); setActiveShowDateId(id); };
  // Agenda lens's "Open casting" action (open-status dates): the label promises
  // casting/offers, so land the sheet on the Offers tab instead of the default Cast tab.
  const openCastingDate = (id: string) => { setSheetInitialTab('offers'); setActiveShowDateId(id); };

  const [newDateOpen, setNewDateOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const { hasRole, currentOrg } = useAuth();
  const navigate = useNavigate();
  const canManage = hasRole('admin') || hasRole('producer');
  const orgId = currentOrg?.id ?? null;
  // Import options for the "New date" split button, reusing the existing flows. An org
  // has exactly one dates source, so "set up" is per-source. The readiness checks are
  // each activated only for their own source (mirrors useGetRunningV3) so other orgs
  // don't pay for their connection queries, and the Airtable one uses the lightweight
  // useAirtableDatesReady (two reads) rather than the full console. Once a source is set
  // up, its menu item opens that source's import settings/importer; otherwise it routes
  // into the Get Running dates flow where the source is set up. Airtable's import settings
  // live in Settings (visible to admin and producer); the sheet importer lives in the Get
  // Running connect step (there is no Settings tab for it).
  const { source: datesSource } = useDatesSource(orgId);
  const airtableReady = useAirtableDatesReady(datesSource === 'airtable' ? orgId : null);
  const sheet = useSheetImport(datesSource === 'sheet' ? orgId : null);
  const airtableSetUp = datesSource === 'airtable' && airtableReady;
  const sheetSetUp = datesSource === 'sheet' && !!sheet.settings.url;
  const handleImportAirtable = () =>
    navigate(airtableSetUp ? `${ROUTES.SETTINGS}?tab=airtable` : ROUTES.GET_RUNNING);
  const handleImportSheet = () =>
    navigate(sheetSetUp ? `${ROUTES.GET_RUNNING}?step=connect` : ROUTES.GET_RUNNING);
  const bookingOn = useFeature('booking_flow');
  // Hire-order CTA: module gate + generate capability + which dates are ready.
  const hireOrdersOn = useFeature('hire_orders');
  const canGenerateHireOrders = useCan('generate_hire_orders');
  // Calendar surface's Confirm-holds action, gated the same as the sheet's own confirm control.
  const canConfirmBookings = useCan('confirm_bookings');
  const { data: hireOrderReady } = useDatesReadyForHireOrder(hireOrdersOn ? orgId : null);
  const readyCount = hireOrderReady?.readyIds.length ?? 0;
  const hireOrderAction = useHireOrderAction();
  const draftHireOrderForDate = (dateId: string) => {
    if (!orgId) return;
    hireOrderAction.mutate({ action: 'draft', org_id: orgId, show_date_id: dateId, notify: false });
  };
  // Calendar surface action: gated by the same generate-hire-orders capability as the
  // per-date inline CTA used to be. A no-op when the viewer can't generate orders.
  const generateHireOrder = (dateId: string) => {
    if (!canGenerateHireOrders) return;
    draftHireOrderForDate(dateId);
  };

  /** The calendar surface's Confirm-holds action: lazily fetch the date's soft_booked ids,
   *  bulk-confirm them, then invalidate the whole bookings domain (never just the counts
   *  sub-key). Always gives feedback and refreshes, even when the cached count was stale
   *  and no rows remain to confirm. */
  async function confirmHoldsForDate(showDateId: string) {
    try {
      const ids = await fetchSoftBookedIdsForDate(supabase, showDateId);
      const { affected } = ids.length
        ? await bulkConfirmSoftBooked(supabase, { ids, now: new Date() })
        : { affected: 0 };
      toast.success(affected ? t('producer.toast.confirmed', { count: affected }) : t('producer.toast.nothingToConfirm'));
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  // Gated the same as the sheet's own confirm control; a no-op otherwise.
  const confirmHolds = (dateId: string) => {
    if (!(canConfirmBookings && bookingOn)) return;
    void confirmHoldsForDate(dateId);
  };

  // Seed filters + deep-link target from the URL once, at first render, instead of
  // a mount setState-in-effect. Guarded so it runs a single time.
  const [urlSeeded, setUrlSeeded] = useState(false);
  if (!urlSeeded) {
    setUrlSeeded(true);
    const status = searchParams.get('status');
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const lensParam = searchParams.get('lens');
    if (status && ['open', 'partially_filled', 'fully_filled', 'cancelled', 'unconfigured'].includes(status)) {
      setStatusFilter(status as DisplayStatus);
    }
    if (from || to) {
      setTimeframe({ from: from ? parseISO(from) : null, to: to ? parseISO(to) : null });
    }
    if (lensParam === 'needs-you' || lensParam === 'month' || lensParam === 'week' || lensParam === 'season' || lensParam === 'agenda') {
      setLens(lensParam);
    }
    // `?date=<show_date_id>` deep-links straight into the detail sheet (e.g. the
    // Today board's "Open the date" / "Read it first" CTAs). `?tab=offers` lands
    // it on the Offers tab, mirroring the in-page "Open casting" action.
    const dateParam = searchParams.get('date');
    if (dateParam) {
      if (searchParams.get('tab') === 'offers') setSheetInitialTab('offers');
      setActiveShowDateId(dateParam);
    }
  }

  // Realtime: invalidate when bookings or show_dates change
  useEffect(() => {
    const channel = supabase
      .channel('shows-bookings-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        queryClient.invalidateQueries({ queryKey: ['bookings'] });
        queryClient.invalidateQueries({ queryKey: ['show-dates'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'show_dates' }, () => {
        queryClient.invalidateQueries({ queryKey: ['show-dates'] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const { data: bookingCounts } = useQuery({
    queryKey: ['bookings', 'counts-by-date', currentOrg?.id],
    enabled: !!currentOrg,
    // A lapsed ask stops counting toward covering only on a re-read.
    refetchInterval: COVERING_REFETCH_MS,
    queryFn: () => fetchBookingCountsByDate(supabase, currentOrg?.id ?? null),
  });

  const { data: showDates, isLoading } = useQuery({
    queryKey: ['show-dates', 'list', currentOrg?.id],
    enabled: !!currentOrg,
    queryFn: () => fetchShowDatesList<ShowDateRow>(supabase, currentOrg?.id ?? null),
  });

  const programOptions = useMemo(() => {
    const set = new Set<string>();
    showDates?.forEach(sd => sd.show?.program && set.add(sd.show.program));
    return Array.from(set).sort();
  }, [showDates]);

  const displayStatus = (sd: ShowDateRow): DisplayStatus => {
    if (sd.status === 'open' && !showSlots(sd.show)) {
      return 'unconfigured';
    }
    return sd.status;
  };

  const filtered = useMemo(() => {
    if (!showDates) return [];
    let list = showDates.filter(sd => {
      const venue = sd.venue ?? '';
      const cityName = sd.city?.name ?? '';
      const matchSearch = search === '' ||
        sd.show?.program?.toLowerCase().includes(search.toLowerCase()) ||
        sd.show?.sub_program?.toLowerCase().includes(search.toLowerCase()) ||
        venue.toLowerCase().includes(search.toLowerCase()) ||
        cityName.toLowerCase().includes(search.toLowerCase());
      const matchProgram = programs.length === 0 || (sd.show?.program && programs.includes(sd.show.program));
      return matchSearch && matchProgram;
    });
    if (timeframe.from || timeframe.to) {
      list = list.filter(sd => inTimeframe(parseDateOnly(sd.date), timeframe));
    }
    if (statusFilter !== 'all') {
      list = list.filter(sd => displayStatus(sd) === statusFilter);
    }
    for (const def of filterableDefs) {
      const f = customFilters[`custom.${def.key}`];
      if (f) list = list.filter(sd => customFilterMatches(sd.custom?.[def.key], def.type, f));
    }
    if (isCustomSort(sort)) {
      const [, key, dir] = sort.split(':');
      const def = customDefs.find(d => d.key === key);
      if (def) {
        const sign = dir === 'desc' ? -1 : 1;
        return [...list].sort((a, b) => sign * compareCustomValues(a.custom?.[key], b.custom?.[key], def.type));
      }
    }
    return applySort(list, sort as SortValue,
      sd => sd.show?.program ?? '',
      sd => parseDateOnly(sd.date)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDates, search, programs, timeframe, statusFilter, sort, customFilters, filterableDefs, customDefs]);

  const producerEntries = useMemo(
    // hireOrderReady is only fetched when hireOrdersOn (query disabled otherwise, see
    // useDatesReadyForHireOrder above), so orderByDate is naturally undefined when the
    // module is off — nothing changes for orgs without hire_orders.
    () => toProducerEntries(filtered, bookingCounts, hireOrderReady?.orderByDate),
    [filtered, bookingCounts, hireOrderReady]
  );

  // ── Run of show button on the date cards ─────────────────────────────────
  // Only with the module on and for staff; one batched summary read for the listed dates.
  // Admins always edit; Production Team needs the edit_run_of_show right (else View).
  const runOfShowOn = useFeature('run_of_show');
  const canEditRunOfShowRight = useCan('edit_run_of_show');
  const isAdmin = hasRole('admin');
  // While capabilities load, useCan answers with the registry default (on), so a producer
  // without the right would briefly see Create. Wait for them, as useRunOfShowAccess does.
  const { isLoading: capabilitiesLoading } = useResolvedCapabilities();
  const runOfShowCards = runOfShowOn && canManage && (isAdmin || !capabilitiesLoading);
  const runOfShowDateIds = useMemo(() => producerEntries.map((e) => e.id), [producerEntries]);
  const { data: runOfShowSummaries } = useRunOfShowSummaries(runOfShowDateIds, { enabled: runOfShowCards });
  const runOfShowContext = useMemo<RunOfShowCardContext | undefined>(
    () =>
      runOfShowCards && runOfShowSummaries
        ? {
            summaries: summariesById(runOfShowSummaries),
            canEdit: isAdmin || canEditRunOfShowRight,
            onOpen: (dateId: string) => navigate(runOfShowPath(dateId)),
          }
        : undefined,
    [runOfShowCards, runOfShowSummaries, isAdmin, canEditRunOfShowRight, navigate]
  );

  // ── "Needs you" queue (calendar surface default lens) ─────────────────────
  // Queue-relevant date ids via the shared `needsYouCandidateDateIds` predicate (also used
  // by the sidebar badge's useNeedsYouCount, so the two cannot drift). Bounded here by the
  // page's own search/status/program filters, same as `producerEntries` itself.
  const needsYouDateIds = useMemo(
    () => needsYouCandidateDateIds(producerEntries),
    [producerEntries]
  );
  const { data: needsYouPeople } = useBookingsWithArtist(orgId, needsYouDateIds);
  const orgZone = useWorkspaceZone();
  const needsYouQueue = useMemo(
    () => buildNeedsYouQueue({
      entries: producerEntries,
      people: needsYouPeople ?? [],
      readyIds: new Set(hireOrderReady?.readyIds ?? []),
      now: new Date(),
      orgZone,
    }),
    [producerEntries, needsYouPeople, hireOrderReady, orgZone]
  );

  // Eligible-artist shortlist for the queue's top at-risk date — threaded to QueueRail.
  const topAtRisk = needsYouQueue.groups.find((g) => g.key === 'at-risk')?.items[0];
  const { data: shortlistResult } = useQuery({
    queryKey: ['bookings', 'shortlist', topAtRisk?.dateId],
    enabled: !!topAtRisk,
    queryFn: () => dryRunOfferTier(supabase, { showDateId: topAtRisk!.dateId, tier: 1 }),
  });
  const queueShortlist = useMemo(() => {
    if (!topAtRisk) return null;
    return {
      dateId: topAtRisk.dateId,
      dateLabel: formatDateWithWeekday(topAtRisk.entry.date),
      artists: (shortlistResult?.candidates ?? []).map((c) => ({ artistId: c.id, name: c.name })),
    };
  }, [topAtRisk, shortlistResult]);

  // "Cleared today" receipts (Needs-you lens footer) — session-local, visual only;
  // "Undo last" pops the most recent entry but does NOT revert the underlying
  // mutation (best-effort visual, per the queue's own design).
  const [clearedToday, setClearedToday] = useState<NeedsYouReceipt[]>([]);
  const addReceipt = (dateId: string, label: string, kind: NeedsYouReceiptKind) => {
    const entry = producerEntries.find((e) => e.id === dateId);
    const title = entry ? entry.program + (entry.subProgram ? ` · ${entry.subProgram}` : '') : dateId;
    setClearedToday((prev) => [...prev, { dateId, title, label, kind }]);
  };
  const onUndoLastReceipt = () => setClearedToday((prev) => prev.slice(0, -1));

  // "Extend 24h" (expires-today secondary) — no gate key on the button itself
  // (NeedsYouLens renders it unconditionally enabled), so the gate lives here.
  const extendHold = (dateId: string) => {
    if (!(canConfirmBookings && bookingOn)) return;
    void extendOfferExpiry(supabase, { showDateId: dateId, hours: 24 })
      .then(({ affected }) => {
        const label = t('needsYou.toast.extended', { count: affected });
        toast.success(label);
        queryClient.invalidateQueries({ queryKey: ['bookings'] });
        if (affected) addReceipt(dateId, label, 'extended');
      })
      .catch((e) => toast.error((e as Error).message));
  };

  /** "Release" (expires-today secondary): decline the date's still-soft_booked
   *  holds — mirrors confirmHoldsForDate's fetch-then-bulk-write shape. */
  async function releaseHoldForDate(showDateId: string) {
    try {
      const ids = await fetchSoftBookedIdsForDate(supabase, showDateId);
      const { affected } = ids.length
        ? await bulkDeclineSoftBooked(supabase, { ids, now: new Date() })
        : { affected: 0 };
      const label = affected
        ? t('needsYou.toast.released', { count: affected })
        : t('producer.toast.nothingToConfirm');
      toast.success(label);
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      if (affected) addReceipt(showDateId, label, 'released');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const releaseHold = (dateId: string) => {
    if (!(canConfirmBookings && bookingOn)) return;
    void releaseHoldForDate(dateId);
  };

  /** "Notify cast" (cancelled group primary): immediate notify-cast invocation,
   *  distinct from the delayed 20:00 confirmation digest. */
  async function notifyCastForDate(showDateId: string) {
    try {
      const { notified } = await notifyCastRequest(supabase, { showDateId });
      const label = t('needsYou.toast.notified', { count: notified });
      toast.success(label);
      queryClient.invalidateQueries({ queryKey: ['show-dates'] });
      // Only record a "cleared today" receipt when someone was actually
      // notified — mirrors extendHold/releaseHoldForDate gating on `affected`.
      if (notified) addReceipt(showDateId, label, 'notified');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const notifyCastAction = (dateId: string) => { void notifyCastForDate(dateId); };

  // Cancelling requires a typed reason (captured by the sheet's own Cancel
  // control — see ShowDateDetailSheet); there's no reason-less cancel mutation,
  // and no un-cancel mutation exists at all. Both queue actions route to
  // opening the sheet rather than inventing backend behavior that doesn't
  // exist — see the task-8 report for the full reasoning.
  const cancelDate = (dateId: string) => openShowDate(dateId);
  const undoCancel = (dateId: string) => openShowDate(dateId);

  // "Preview" (ready-to-issue secondary). The `generate-hire-orders` `preview`
  // action only supports `order_id` (or none, for a generic sample) — a
  // ready-to-issue date has no order yet, so there is no per-date preview to
  // call. Routes to the sheet instead of firing a mutation that would silently
  // render the org's generic sample document under a date-specific label.
  const previewHireOrder = (dateId: string) => openShowDate(dateId);

  /** Offer the queue's shortlisted artist for the top at-risk date. There is no
   *  single-artist offer endpoint — `openOfferTier` offers the WHOLE eligible
   *  tier, so a per-artist "Offer" click must never call it directly (that
   *  would silently offer everyone shortlisted, not just the clicked row).
   *  Routes to the casting UI instead, same as `openCasting`, so the producer
   *  picks who to offer explicitly on the Offers tab. */
  const offerArtist = (dateId: string, _artistId: string) => openCastingDate(dateId);

  // Both bulk wrappers push a receipt per date once dispatched — `confirmAll`
  // after the shared `confirmHoldsForDate` calls settle (it swallows its own
  // errors internally rather than rejecting, so `.then()` always fires once
  // every date has been attempted); `generateAll` right after firing, since
  // `draftHireOrderForDate` is a fire-and-forget `.mutate()` with no promise
  // to await. Deliberately NOT added inside `confirmHoldsForDate`/
  // `draftHireOrderForDate` themselves — those are shared with Month/Agenda/
  // DayRail, which have no "Cleared today" concept.
  const confirmAll = (ids: string[]) => {
    if (!(canConfirmBookings && bookingOn)) return;
    void Promise.all(ids.map((id) => confirmHoldsForDate(id))).then(() => {
      ids.forEach((id) => addReceipt(id, t('needsYou.toast.confirmedAll'), 'confirmedAll'));
    });
  };
  const generateAll = (ids: string[]) => {
    if (!canGenerateHireOrders) return;
    ids.forEach((id) => {
      draftHireOrderForDate(id);
      addReceipt(id, t('needsYou.toast.generatedAll'), 'generatedAll');
    });
  };

  // Cockpit pager: walk the current filtered/sorted list from the open sheet.
  const sheetPager = useMemo(() => {
    const pos = pagerPosition(filtered.map(sd => sd.id), activeShowDateId);
    if (!pos) return undefined;
    return {
      index: pos.index,
      total: pos.total,
      onPrev: () => { if (pos.prevId) openShowDate(pos.prevId); },
      onNext: () => { if (pos.nextId) openShowDate(pos.nextId); },
    };
  }, [activeShowDateId, filtered]);

  const updateStatusFilter = (v: 'all' | DisplayStatus) => {
    setStatusFilter(v);
    const next = new URLSearchParams(searchParams);
    if (v === 'all') next.delete('status'); else next.set('status', v);
    setSearchParams(next, { replace: true });
  };

  // Strip the `?date=`/`?tab=` deep-link params when the sheet closes so an
  // in-tab reload doesn't reopen a date the user has already dismissed.
  const clearDeepLinkParams = () => {
    if (!searchParams.has('date') && !searchParams.has('tab')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('date');
    next.delete('tab');
    setSearchParams(next, { replace: true });
  };

  const updateLens = (key: string) => {
    setLens(key as 'needs-you' | 'month' | 'week' | 'season' | 'agenda');
    const next = new URLSearchParams(searchParams);
    next.set('lens', key);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-display-sm font-semibold tracking-tight">{t('producer.title')}</h1>
          <p className="text-lead text-muted-foreground mt-1">{t('producer.subtitle')}</p>
        </div>
        <FinishSetupLink steps={stepsForRoute(ROUTES.BOOKINGS)} />
      </div>

      {canManage && hireOrdersOn && readyCount > 0 && (
        <HireOrderReadyBanner
          title={t('producer.hireOrderReady.title', { count: readyCount })}
          description={t('producer.hireOrderReady.description')}
          ctaLabel={t('producer.hireOrderReady.cta')}
          onCta={() => setWizardOpen(true)}
          disabled={!canGenerateHireOrders}
          ctaTitle={canGenerateHireOrders ? undefined : t('producer.noHireOrderPermission')}
        />
      )}

      <PageMini page="bookings" />

      <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t('producer.searchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <FilterChipsBar
          showStatus
          statusValue={statusFilter}
          statusOptions={STATUS_OPTIONS}
          onStatusChange={updateStatusFilter}
          showProgram
          programOptions={programOptions}
          programs={programs}
          onProgramsChange={setPrograms}
          showTimeframe={false}
          timeframe={timeframe}
          onTimeframeChange={setTimeframe}
          filterableDefs={filterableDefs}
          customFilters={customFilters}
          onCustomFilterChange={(def, v) => setCustomFilters(prev => ({ ...prev, [`custom.${def.key}`]: v }))}
          onCustomFilterClear={(def) => setCustomFilters(prev => {
            const next = { ...prev };
            delete next[`custom.${def.key}`];
            return next;
          })}
        />
        <SortControl value={sort} onChange={setSort} chronoLabel={t('producer.sortChronoLabel')} extraOptions={sortExtraOptions} />
        {canManage && (
          <div className="ml-auto flex items-center">
            <Button className="rounded-r-none" onClick={() => setNewDateOpen(true)}>{t('producer.newDate')}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className="rounded-l-none border-l border-primary-foreground/25 px-2"
                  aria-label={t('producer.datesMenu.aria')}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setNewDateOpen(true)}>{t('producer.datesMenu.byHand')}</DropdownMenuItem>
                <DropdownMenuItem onClick={handleImportAirtable}>{t('producer.datesMenu.airtable')}</DropdownMenuItem>
                <DropdownMenuItem onClick={handleImportSheet}>{t('producer.datesMenu.sheet')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-12" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center text-muted-foreground py-12">{t('producer.emptyState')}</div>
      ) : (
        <CalendarSurface
          role="producer"
          producerEntries={producerEntries}
          lens={lens}
          onLensChange={updateLens}
          needsYouQueue={needsYouQueue}
          queueShortlist={queueShortlist}
          clearedToday={clearedToday}
          seasonReadyIds={new Set(hireOrderReady?.readyIds ?? [])}
          onUndoLastReceipt={onUndoLastReceipt}
          onNewDate={() => setNewDateOpen(true)}
          runOfShow={runOfShowContext}
          actions={{
            confirmHolds,
            generateHireOrder,
            openDate: openShowDate,
            openCasting: openCastingDate,
            extendHold,
            releaseHold,
            notifyCast: notifyCastAction,
            cancelDate,
            undoCancel,
            previewHireOrder,
            offerArtist,
            confirmAll,
            generateAll,
          }}
          actionGates={{
            confirmHolds: {
              disabled: !(canConfirmBookings && bookingOn),
              title: t('producer.noConfirmPermission'),
            },
            generateHireOrder: {
              disabled: !canGenerateHireOrders,
              title: t('producer.noHireOrderPermission'),
            },
          }}
          // The range-select SelectionBar's bulk buttons (Phase 4, Task 7) reuse the
          // same gate-checked per-date callbacks as the rest of the page — the loop
          // is the only new behavior, the mutations themselves (and their
          // toast+invalidate side effects) are unchanged. bulkGates mirrors
          // actionGates so the bar is disabled/titled identically to the per-date
          // controls it stands in for.
          onBulkConfirm={(ids) => ids.forEach((id) => confirmHolds(id))}
          onBulkGenerate={(ids) => ids.forEach((id) => generateHireOrder(id))}
          bulkGates={{
            confirm: {
              disabled: !(canConfirmBookings && bookingOn),
              title: t('producer.noConfirmPermission'),
            },
            generate: {
              disabled: !canGenerateHireOrders,
              title: t('producer.noHireOrderPermission'),
            },
          }}
        />
      )}
      </div>

      <ShowDateDetailSheet
        showDateId={activeShowDateId}
        open={!!activeShowDateId}
        onOpenChange={o => { if (!o) { setActiveShowDateId(null); clearDeepLinkParams(); } }}
        pager={sheetPager}
        initialTab={sheetInitialTab}
      />
      <ShowDateFormDialog open={newDateOpen} onOpenChange={setNewDateOpen} mode="create" />
      <NewOrderWizard open={wizardOpen} onOpenChange={setWizardOpen} orgId={orgId} />
    </div>
  );
}
