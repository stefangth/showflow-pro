import { useTranslation } from "react-i18next";
import { useWorkspaceZone } from "@/hooks/useWorkspaceZone";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { dryRunOfferTier, openOfferTier, type DryRunResult } from "@/data/bookings";
import { fetchCastMemberCounts } from "@/data/casts";
import { useShows } from "@/hooks/useShows";
import { useCities } from "@/hooks/useCities";
import { useTierCastMap } from "@/hooks/useTierLadder";
import { useBookingFlow, useFlowTimes } from "@/hooks/useBookingFlow";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Metric } from "@/components/ui/metric";
import { Skeleton } from "@/components/ui/skeleton";
import { WizardFooterAction } from "@/components/getRunning/v3/WizardFooterAction";
import { showTitle } from "@/lib/autopilot/today";
import { describeTonightStandalone } from "@/lib/bookings/timingCopy";
import { formatClockTime, formatDateWithWeekday } from "@/lib/dates";
import { readEdgeError } from "@/lib/edgeErrors";
import { toErrorMessage } from "@/lib/errors";
import { resolveNextOfferTarget } from "@/lib/offerTarget";
import type { QuickStartDate } from "@/lib/getRunning/quickStart";
import { useCastDisplayName } from "./useCastDisplayName";
import { FIX_LINKS, fixFor, sendReasonKey } from "./sendReasons";

/** supabase-js hides a non-2xx body behind a generic message; read the engine's own reason
 *  back out so it can be mapped to copy (a 409 "Booking flow is off" is not a retry case). */
async function withEdgeReason<T>(call: () => Promise<T>): Promise<T> {
  let failure: unknown;
  try {
    return await call();
  } catch (e) {
    failure = e;
  }
  // Rethrown as a plain Error carrying the engine's sentence: the caller only ever reads the
  // message, and the original husk says nothing but "non-2xx status code".
  throw new Error(await readEdgeError(failure));
}

/** Exclusion counts from the dry run, in the order they are worth reading. */
const EXCLUSIONS = [
  ["blocked", "blocked"],
  ["missingSkills", "missingSkills"],
  ["notEligible", "notEligible"],
  ["inactive", "inactive"],
  ["alreadyBooked", "alreadyBooked"],
] as const satisfies readonly (readonly [keyof DryRunResult["excluded"], string])[];

function Fact({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-control text-foreground">{children}</dd>
    </div>
  );
}

/**
 * The quick start's last step: what will be asked (the target date's facts and the cast
 * ranked first in its city), what happens next (narrated from the org's real booking flow),
 * and the one call that sends it, `open-offer-tier` at tier 1, the same call the date
 * cockpit makes. Every other prerequisite is left to that function: its dry run runs first,
 * and with nobody to ask the button stays disabled with the engine's reason, in the app's own
 * words where the message is known (`sendReasons.ts`), plus a link to the matching fix.
 */
export function SendFirstAskStep({
  orgId,
  target,
  onNotYet,
  onSent,
}: {
  orgId: string | null;
  target: QuickStartDate | null;
  onNotYet: () => void;
  onSent: () => void;
}): JSX.Element {
  const { t } = useTranslation("quickStart");
  const { t: tBooking } = useTranslation("bookingCopy");
  const qc = useQueryClient();
  const displayName = useCastDisplayName();
  const shows = useShows();
  const cities = useCities();
  const tiers = useTierCastMap(target?.showId, target?.cityId);
  const counts = useQuery({
    queryKey: ["cast-members-counts", orgId],
    enabled: !!orgId,
    queryFn: () => fetchCastMemberCounts(supabase, orgId),
  });
  // Same org guard as FirstOfferCard / TimingStep: never narrate the platform default flow.
  const flowQ = useBookingFlow(orgId);
  const flow = orgId ? flowQ.data : null;
  const { data: times } = useFlowTimes(orgId);
  const orgZone = useWorkspaceZone();
  const dry = useQuery({
    queryKey: ["quick-start", "dry-run", target?.id],
    enabled: !!target,
    queryFn: () => withEdgeReason(() => dryRunOfferTier(supabase, { showDateId: target!.id, tier: 1 })),
  });

  const send = useMutation({
    mutationFn: () => withEdgeReason(() => openOfferTier(supabase, { showDateId: target!.id, tier: 1 })),
    onSuccess: (res) => {
      // A call that created nothing is not a sent ask: say why and stay on the step.
      if (res.offersCreated < 1) {
        toast.error(localise(res.message) ?? t("send.failed"));
        return;
      }
      toast.success(t("send.sentToast", { count: res.offersCreated }));
      qc.invalidateQueries({ queryKey: ["bookings"] });
      qc.invalidateQueries({ queryKey: ["quick-start"] });
      onSent();
    },
    onError: (e) => toast.error(localise(toErrorMessage(e, t("send.failed"))) ?? t("send.failed")),
  });

  /** The engine's sentence in the app's own words when known, else as sent. */
  function localise(message: string | null | undefined): string | null {
    const key = sendReasonKey(message);
    return key ? t(`send.reason.${key}`) : (message ?? null);
  }

  if (!target) return <p className="text-control text-muted-foreground">{t("send.noDate")}</p>;

  const show = shows.data?.find((s) => s.id === target.showId);
  const city = cities.data?.find((c) => c.id === target.cityId);
  const cityName = city?.name ?? "";
  const tierOne = tiers.data ? resolveNextOfferTarget(tiers.data, 1) : null;
  const tierOneCasts = tiers.data?.find((r) => r.tier === 1)?.casts ?? [];

  const candidates = dry.data?.candidates.length ?? 0;
  // A refusal (409: flow off, direct booking) arrives as an error but is a known reason, not
  // a failure to retry. Only an unknown error gets the generic retry line.
  const errorReason = dry.isError ? sendReasonKey(toErrorMessage(dry.error, "")) : null;
  const nobody = (!!dry.data && candidates === 0) || errorReason !== null;
  const engineMessage = dry.data && candidates === 0 ? dry.data.message : null;
  const reason = errorReason ?? sendReasonKey(engineMessage);
  const reasonText = reason ? t(`send.reason.${reason}`) : engineMessage;
  const fix = nobody ? fixFor(reason, dry.data?.excluded) : null;
  const canSend = !!dry.data && candidates > 0 && !send.isPending;
  const narration = times ? describeTonightStandalone(times, flow, tBooking, orgZone) : null;

  let asked: React.ReactNode;
  if (tiers.isLoading) asked = <Skeleton className="h-4 w-32" />;
  else if (tierOne?.kind === "cast") {
    const members = counts.data?.[tierOne.cast.id] ?? 0;
    asked = (
      <span className="flex flex-wrap items-baseline gap-1">
        <span className="font-medium">{displayName(tierOne.cast)}</span>
        <span className="text-muted-foreground" aria-hidden="true">
          ·
        </span>
        <Metric size="body">{members}</Metric>
        <span className="text-muted-foreground">{t("send.facts.activeMembers", { count: members })}</span>
      </span>
    );
  } else if (tierOneCasts.length > 0) asked = tierOneCasts.map(displayName).join(", ");
  else asked = t("send.facts.nobodyRanked", { city: cityName });

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 rounded-card border border-border p-3 @2xl:grid-cols-3">
        <Fact label={t("send.facts.production")}>{show ? showTitle(show.program, show.sub_program) : <Skeleton className="h-4 w-24" />}</Fact>
        <Fact label={t("send.facts.date")}>
          <Metric size="body">{formatDateWithWeekday(target.date)}</Metric>
        </Fact>
        <Fact label={t("send.facts.time")}>
          <Metric size="body">{target.session1 ? formatClockTime(target.session1) : ""}</Metric>
        </Fact>
        <Fact label={t("send.facts.city")}>{cityName}</Fact>
        <Fact label={t("send.facts.needed")}>
          <Metric size="body">{show?.main_cast_slots ?? 0}</Metric>
        </Fact>
        <Fact label={t("send.facts.asked")}>{asked}</Fact>
      </dl>

      {dry.isLoading && <p className="text-xs text-muted-foreground">{t("send.checking")}</p>}
      {dry.isError && !errorReason && <p className="text-xs text-destructive">{t("send.dryRunFailed")}</p>}

      {nobody && (
        <div data-testid="quick-start-nobody" className="space-y-1.5 rounded-card border border-border p-3">
          <p className="text-control font-semibold text-foreground">{t("send.blocked.title")}</p>
          {reasonText && <p className="text-xs text-muted-foreground">{reasonText}</p>}
          {dry.data && (
            <ul className="space-y-0.5 text-xs text-muted-foreground">
              {EXCLUSIONS.filter(([field]) => dry.data.excluded[field] > 0).map(([field, key]) => (
                <li key={field}>
                  <Metric size="inline">{dry.data.excluded[field]}</Metric> {t(`send.excluded.${key}`)}
                </li>
              ))}
            </ul>
          )}
          {fix && (
            <Link to={FIX_LINKS[fix]} className="text-xs font-medium text-accent-600 underline-offset-2 hover:underline">
              {t(`send.fix.${fix}`)}
            </Link>
          )}
        </div>
      )}

      {flow && (narration || flow.artist_acceptance) && (
        <div className="space-y-1 rounded-card border border-accent-200 bg-accent-tint p-3">
          <Eyebrow tone="accent">{t("send.next.title")}</Eyebrow>
          {narration && <p className="text-xs leading-snug text-foreground">{narration}</p>}
          {flow.artist_acceptance && (
            <p className="text-xs leading-snug text-foreground">
              {flow.producer_confirmation ? t("send.next.held") : t("send.next.instant")}
            </p>
          )}
        </div>
      )}

      <WizardFooterAction>
        <Button type="button" variant="outline" size="sm" onClick={onNotYet}>
          {t("send.notYet")}
        </Button>
        <Button type="button" size="sm" disabled={!canSend} onClick={() => send.mutate()}>
          {send.isPending ? t("send.sending") : t("send.send")}
        </Button>
      </WizardFooterAction>
    </div>
  );
}
