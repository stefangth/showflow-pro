import { useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceZone } from "@/hooks/useWorkspaceZone";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ROUTES } from "@/config/app.config";
import { useAuth } from "@/features/auth/AuthContext";
import { useShows } from "@/hooks/useShows";
import { useCities } from "@/hooks/useCities";
import { useCreateShowDate, useUpdateShowDate } from "@/hooks/useShowDates";
import { useBookingFlow, useFlowTimes } from "@/hooks/useBookingFlow";
import { useEntitlements } from "@/hooks/useEntitlements";
import { openOfferTier, fetchOpenedTiers } from "@/data/bookings";
import { fetchShowDatesForShow } from "@/data/showDates";
import { isSyncedDate, findDuplicateDate } from "@/lib/catalog";
import { shouldAutoOpenTier1 } from "@/lib/bookings";
import { showSlots } from "@/lib/settings";
import { scheduleChangeNote } from "@/lib/notifications/scheduleChangeCopy";
import { dateSourceNote } from "@/lib/bookings/actionCopy";
import { showIdentityLabel } from "@/types";
import { formatPlannedLength, parsePlannedLength } from "@/lib/runOfShow/plannedLength";
import { toDateKey, parseDateOnly, formatDateDMY, formatWallClock, getViewerFormat, isPastDate } from "@/lib/dates";
import { parseClockInput } from "@/lib/formats";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// A session time is typed in either clock (19:30 or 7:30 pm) and saved as 24 hour HH:MM.
const time = z
  .string()
  .optional()
  .refine((v) => !v?.trim() || parseClockInput(v) !== null, "Use a time like 19:30 or 7:30 pm")
  .transform((v) => (v?.trim() ? (parseClockInput(v) ?? "") : ""));
const schema = z.object({
  showId: z.string().min(1, "Production is required"),
  date: z.string().min(1, "Date is required"),
  session1: time, session2: time, session3: time,
  venue: z.string().optional().or(z.literal("")),
  cityId: z.string().optional().or(z.literal("")),
  notes: z.string().optional().or(z.literal("")),
  // Hours and minutes; parsePlannedLength owns the rule (1 minute to 24 hours).
  plannedLength: z.string().refine((v) => parsePlannedLength(v) !== "invalid", "invalid"),
});
type FormValues = z.infer<typeof schema>;

/** A stored session time as the person reads it: 19:30, or 7:30 PM on a 12 hour clock. */
function sessionValue(stored: string | null | undefined): string {
  return stored ? formatWallClock(stored.slice(0, 5)) : "";
}
const orNull = (s: string | undefined) => (s && s.trim() !== "" ? s : null);

interface EditDate {
  id: string; show_id: string; date: string;
  session_1: string | null; session_2: string | null; session_3: string | null;
  venue: string | null; city_id: string | null; notes: string | null;
  airtable_record_id: string | null; status: string;
  duration_minutes?: number | null;
}

/** A field the dialog focuses when it opens, for the run of show's Add start and Add length. */
export type ShowDateFormFocus = "session1" | "plannedLength";

export function ShowDateFormDialog({
  open, onOpenChange, mode, showDate, defaultShowId, allowOpenOffers = true, focusField,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  mode: "create" | "edit";
  showDate?: EditDate | null;
  defaultShowId?: string | null;
  /** False hides the "start asking now" box and never opens tier 1 on save, in either mode.
   *  The quick start passes it: there the first ask is only ever sent from its own last
   *  step, after a dry run, never as a side effect of adding the date. */
  allowOpenOffers?: boolean;
  /** Focus this field on open instead of the first one. A disabled field (a synced date's
   *  sessions) falls back to the dialog's default focus. */
  focusField?: ShowDateFormFocus;
}) {
  const { t } = useTranslation("showsDetail");
  const { t: tAction } = useTranslation("bookingCopy");
  const { currentOrg } = useAuth();
  const queryClient = useQueryClient();
  const { data: shows } = useShows();
  const citiesQ = useCities();
  const cities = citiesQ.data;
  // An empty ARRAY and an unread catalog are different facts: a failed or in flight read
  // must never render as a reassuring "no cities yet" (same rule as CityCatalogField).
  const noCitiesYet = !citiesQ.isLoading && !citiesQ.isError && (cities ?? []).length === 0;
  const { data: flow } = useBookingFlow();
  const { data: flowTimes } = useFlowTimes(currentOrg?.id ?? null);
  // This note makes a factual claim about what the server-side digest pipeline will do for
  // THIS org (send-confirmation-digest only ever iterates entitled orgs, filterEntitledOrgs
  // in _shared/settings.ts), not a permission check on whether the current user may use a
  // gated surface. useModuleGate is the right hook for the latter, but its super-admin
  // exemption (matching ModuleGate/ProtectedRoute's god-mode convention) would make a
  // non-impersonating super-admin editing a date in a genuinely unentitled org see this note
  // assert a pipeline that will not actually run for that org: useModuleGate.allow is true
  // for them regardless of the org's real row. Reading useEntitlements().features directly
  // has no such exemption, so the claim always reflects the org's actual entitlement. isLoading
  // still fails closed (no note while unresolved) for the same reason useModuleGate's `pending`
  // did: a plausible but wrong claim is worse than a brief silence.
  const { features: entitledFeatures, isLoading: entitlementsLoading } = useEntitlements();
  const bookingFlowEnabled = entitledFeatures.has("booking_flow");
  const bookingFlowPending = entitlementsLoading;
  const create = useCreateShowDate();
  const update = useUpdateShowDate();
  const synced = mode === "edit" && !!showDate && isSyncedDate(showDate);
  const [openOffers, setOpenOffers] = useState(false);
  const [dupWarning, setDupWarning] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      showId: showDate?.show_id ?? defaultShowId ?? "",
      date: showDate?.date ?? "",
      session1: sessionValue(showDate?.session_1), session2: sessionValue(showDate?.session_2), session3: sessionValue(showDate?.session_3),
      venue: showDate?.venue ?? "", cityId: showDate?.city_id ?? "", notes: showDate?.notes ?? "",
      plannedLength: formatPlannedLength(showDate?.duration_minutes),
    },
  });
  useEffect(() => {
    if (open) {
      form.reset({
        showId: showDate?.show_id ?? defaultShowId ?? "", date: showDate?.date ?? "",
        session1: sessionValue(showDate?.session_1), session2: sessionValue(showDate?.session_2), session3: sessionValue(showDate?.session_3),
        venue: showDate?.venue ?? "", cityId: showDate?.city_id ?? "", notes: showDate?.notes ?? "",
        plannedLength: formatPlannedLength(showDate?.duration_minutes),
      });
      setDupWarning(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, showDate, defaultShowId]);

  // The open-tier-1 default mirrors the org's booking flow: checked when it auto-opens tier 1
  // for a new date (Settings > Booking flow > "Open tier 1 automatically when a new date is
  // ready"), unchecked when it does not. Re-seeded when the flow query resolves so a cold open
  // lands on the real setting, but never once the producer has toggled it by hand
  // (offersTouched), so a late refetch cannot erase their choice for this date.
  const offersTouched = useRef(false);
  useEffect(() => {
    if (open) offersTouched.current = false;
  }, [open]);
  useEffect(() => {
    if (!open || offersTouched.current) return;
    setOpenOffers((flow?.auto_open_tier1 ?? true) && (flow?.artist_acceptance ?? true));
  }, [open, flow]);

  const activeShows = useMemo(() => (shows ?? []).filter((s) => s.status !== "archived"), [shows]);
  const showId = form.watch("showId");
  const dateStr = form.watch("date");
  const chosenShow = activeShows.find((s) => s.id === showId);
  const slotsConfigured = !!(chosenShow && showSlots(chosenShow));

  useEffect(() => {
    if (mode !== "create" || !showId || !dateStr) { setDupWarning(null); return; }
    let cancelled = false;
    fetchShowDatesForShow(supabase, showId).then((rows) => {
      if (cancelled) return;
      const dup = findDuplicateDate(rows, { showId, date: dateStr });
      setDupWarning(dup ? "A non-cancelled date already exists for this production on that day." : null);
    });
    return () => { cancelled = true; };
  }, [mode, showId, dateStr]);

  const onSubmit = async (v: FormValues) => {
    // The schema already rejected "invalid", so this is minutes or null.
    const parsedLength = parsePlannedLength(v.plannedLength);
    const durationMinutes = parsedLength === "invalid" ? null : parsedLength;
    try {
      if (mode === "edit" && showDate) {
        await update.mutateAsync({
          id: showDate.id,
          patch: synced
            // Airtable never writes duration_minutes, so a synced date keeps its length editable.
            ? { notes: orNull(v.notes), duration_minutes: durationMinutes }
            : {
                date: v.date, session_1: orNull(v.session1), session_2: orNull(v.session2), session_3: orNull(v.session3),
                venue: orNull(v.venue), city_id: orNull(v.cityId), notes: orNull(v.notes),
                duration_minutes: durationMinutes,
              },
        });
        toast.success(t("showDateForm.toast.dateUpdated"));
        // A saved edit can newly satisfy the auto-open conditions (e.g. sessions just
        // filled in). Wrapped in its own try/catch so a failed auto-open never breaks
        // the save the user already succeeded at.
        if (flow && allowOpenOffers) {
          try {
            const hasSession = Boolean(v.session1 || v.session2 || v.session3);
            const openedTiers = await fetchOpenedTiers(supabase, showDate.id);
            if (shouldAutoOpenTier1({ flow, hasSession, openedTiers })) {
              const res = await openOfferTier(supabase, { showDateId: showDate.id, tier: 1 });
              // Match the sheet's own open-tier mutation: bust the bookings prefix (new
              // suggested bookings) and this date's opened-tiers cache.
              queryClient.invalidateQueries({ queryKey: ["bookings"] });
              queryClient.invalidateQueries({ queryKey: ["offer-tiers", "opened", showDate.id] });
              if (res.offersCreated > 0) toast.success(t("showDateForm.toast.tier1AutoOpened", { count: res.offersCreated }));
            }
          } catch (e) {
            toast.error((e as Error).message);
          }
        }
      } else {
        if (!currentOrg) { toast.error(t("showDateForm.toast.noActiveOrg")); return; }
        const { id } = await create.mutateAsync({
          orgId: currentOrg.id, showId: v.showId, date: v.date,
          session1: orNull(v.session1), session2: orNull(v.session2), session3: orNull(v.session3),
          venue: orNull(v.venue), cityId: orNull(v.cityId), notes: orNull(v.notes),
          durationMinutes,
        });
        if (allowOpenOffers && openOffers && slotsConfigured) {
          try {
            const res = await openOfferTier(supabase, { showDateId: id, tier: 1 });
            // Same convention as the edit-path auto-open: bust the bookings prefix
            // and this date's opened-tiers cache so open sheets do not go stale.
            queryClient.invalidateQueries({ queryKey: ["bookings"] });
            queryClient.invalidateQueries({ queryKey: ["offer-tiers", "opened", id] });
            toast.success(res.offersCreated > 0 ? t("showDateForm.toast.dateCreatedWithOffers", { count: res.offersCreated }) : t("showDateForm.toast.dateCreated"));
          } catch { toast.success(t("showDateForm.toast.dateCreatedOffersFailed")); }
        } else {
          toast.success(t("showDateForm.toast.dateCreated"));
        }
      }
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const pending = create.isPending || update.isPending;
  const err = form.formState.errors;
  const selectedDate = dateStr ? parseDateOnly(dateStr) : undefined;
  // Synced dates disable the session inputs below (Airtable owns them), so a note about
  // the consequence of changing one here would not be true for this dialog. Also withheld
  // until useFlowTimes actually resolves: falling back to the platform default hour while
  // it loads used to state a plausible but wrong hour for any org configured to a
  // different one. A brief silence is honest; a stale hour is not. Same reasoning for
  // bookingFlowPending: scheduleChangeNote already treats a false entitlement as "no
  // note", but gating here too keeps the condition self-documenting and symmetric with the
  // flowTimes check right next to it.
  const orgZone = useWorkspaceZone();
  const changeNote = mode === "edit" && !synced && flowTimes !== undefined && !bookingFlowPending
    ? scheduleChangeNote(bookingFlowEnabled, flow, flowTimes.confirmationDigestHour, orgZone)
    : null;
  // A dialog gets ONE DialogDescription: Radix wires it to the dialog's aria-describedby, and
  // two would emit two ids. changeNote is edit-only and DATE_SOURCE_NOTE create-only, so at
  // most one is ever non-null today, but selecting the single description here makes that a
  // structural guarantee rather than a coincidence a later edit to changeNote's mode gate
  // could quietly break.
  const dialogDescription = mode === "create" ? dateSourceNote(tAction) : changeNote;
  // Warn, never block: back-filling a historical date for records is legitimate, and the
  // Airtable sync creates past dates on a path that never touches this dialog, so the picker
  // keeps every cell selectable and submit stays enabled. The warning only has to stop the
  // typo. `isPastDate` compares two `toDateKey` calendar days, so it is timezone-safe on both
  // sides and today itself is never "past" (a date scheduled for later today is not a typo).
  // Withheld in two states where the sentence would be noise rather than a catch:
  //   - a synced date, whose date field is disabled here (Airtable owns it), so the producer
  //     could not act on the warning even if they wanted to;
  //   - an edit that has not moved the date, since an already-historical date is normal data
  //     and nagging about it every time someone opens the dialog to fix a venue says nothing
  //     about anything the user just did.
  const dateMoved = mode === "create" || (!!showDate && dateStr !== showDate.date);
  const pastDateWarning = !synced && dateMoved && !!selectedDate && isPastDate(selectedDate);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          if (!focusField || (synced && focusField === "session1")) return;
          e.preventDefault();
          form.setFocus(focusField);
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode === "edit" ? t("showDateForm.editDate") : t("showDateForm.newDate")}
            {synced && <Badge variant="secondary" className="bg-well-tint text-muted-foreground">{t("showDateForm.syncedFromAirtable")}</Badge>}
          </DialogTitle>
          {dialogDescription && <DialogDescription className="text-xs">{dialogDescription}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("showDateForm.production")}</Label>
            <Select value={showId} onValueChange={(v) => form.setValue("showId", v, { shouldValidate: true })} disabled={mode === "edit"}>
              <SelectTrigger><SelectValue placeholder={t("showDateForm.chooseProduction")} /></SelectTrigger>
              <SelectContent>
                {activeShows.map((s) => <SelectItem key={s.id} value={s.id}>{showIdentityLabel(s)}</SelectItem>)}
              </SelectContent>
            </Select>
            {err.showId && <p className="text-xs text-destructive">{err.showId.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>{t("showDateForm.date")}</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" data-testid="date-trigger" disabled={synced} className="w-full justify-start font-normal">
                  {selectedDate ? formatDateDMY(selectedDate) : t("showDateForm.pickDate")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar mode="single" weekStartsOn={1} selected={selectedDate}
                  onSelect={(d) => d && form.setValue("date", toDateKey(d), { shouldValidate: true })} />
              </PopoverContent>
            </Popover>
            {/* log_show_date_schedule_change only fires on session_1/2/3/status, never on the
                date column itself, so moving this dialog's own headline field notifies nobody.
                Tied to changeNote's own visibility so it only appears when the schedule note
                above it does (edit mode, not synced, notifications actually a live concept). */}
            {changeNote && (
              <p className="text-xs text-muted-foreground">{t("showDateForm.movingDateNote")}</p>
            )}
            {err.date && <p className="text-xs text-destructive">{err.date.message}</p>}
            {/* One live region for both date warnings, always mounted (empty when there is
                nothing to say) so only its CONTENTS change. A `role="status"` element that
                mounts together with its own text is unreliably announced: several assistive
                technologies only announce mutations inside a region that already existed,
                and both warnings render inside an open Radix popover where nothing else
                would speak for them. Same persistent sr-only pattern as PeopleTab's search
                status; the visible copy below stays purely visual so nothing is announced
                twice. */}
            <p data-testid="date-warning-status" className="sr-only" role="status" aria-live="polite">
              {[pastDateWarning ? t("showDateForm.pastDateWarning") : null, dupWarning]
                .filter(Boolean)
                .join(" ")}
            </p>
            {pastDateWarning && <p className="text-xs text-warning">{t("showDateForm.pastDateWarning")}</p>}
            {dupWarning && <p className="text-xs text-warning">{dupWarning}</p>}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(["session1", "session2", "session3"] as const).map((name, i) => (
              <div key={name} className="space-y-1.5">
                <Label htmlFor={name}>{t("showDateForm.session", { n: i + 1 })}</Label>
                <Input id={name} placeholder={getViewerFormat().clock === "h12" ? formatWallClock("19:30") : t("showDateForm.sessionPlaceholder")} disabled={synced} {...form.register(name)} />
                {err[name] && <p className="text-xs text-destructive">{err[name]?.message}</p>}
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plannedLength">{t("showDateForm.plannedLength")}</Label>
            <Input
              id="plannedLength"
              inputMode="numeric"
              placeholder={t("showDateForm.plannedLengthPlaceholder")}
              aria-describedby="plannedLength-hint"
              aria-invalid={err.plannedLength ? true : undefined}
              className="max-w-40 tabular-nums"
              {...form.register("plannedLength")}
            />
            {err.plannedLength ? (
              <p id="plannedLength-hint" className="text-xs text-destructive">{t("showDateForm.plannedLengthInvalid")}</p>
            ) : (
              <p id="plannedLength-hint" className="text-xs text-muted-foreground">{t("showDateForm.plannedLengthHint")}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="venue">{t("showDateForm.venue")}</Label>
              <Input id="venue" disabled={synced} {...form.register("venue")} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("showDateForm.city")}</Label>
              <Select value={form.watch("cityId")} onValueChange={(v) => form.setValue("cityId", v)} disabled={synced}>
                <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  {(cities ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {/* Cities are ONE org-wide catalog owned by Settings > Casts & coverage. This
                  picker cannot create one, and with an empty catalog it offers nothing and
                  points nowhere, so say where they come from. The production dialog's inline
                  creator is a second door onto the same catalog, not a per-date one, so it
                  is not what this hint points at. */}
              {noCitiesYet && (
                <p className="text-xs text-muted-foreground">
                  {t("showDateForm.noCitiesHint")}{" "}
                  <Link
                    to={`${ROUTES.SETTINGS}?tab=casts-coverage`}
                    className="font-medium text-accent-600 underline-offset-2 hover:underline"
                  >
                    {t("showDateForm.noCitiesLink")}
                  </Link>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">{t("showDateForm.notes")}</Label>
            <Textarea id="notes" {...form.register("notes")} />
          </div>

          {mode === "create" && allowOpenOffers && !(flow && !flow.artist_acceptance) && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm">
                <Checkbox id="open-offers" checked={openOffers} disabled={!slotsConfigured} onCheckedChange={(c) => { offersTouched.current = true; setOpenOffers(!!c); }} />
                <Label htmlFor="open-offers" className={`font-normal ${slotsConfigured ? "" : "text-muted-foreground"}`}>
                  {slotsConfigured ? t("showDateForm.openTier1Now") : t("showDateForm.openTier1NowConfigure")}
                </Label>
              </div>
              <p className="pl-6 text-xs text-muted-foreground">{t("showDateForm.openTier1FlowHint")}</p>
            </div>
          )}

          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? t("showDateForm.saving") : mode === "edit" ? t("showDateForm.saveDate") : t("showDateForm.createDate")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
