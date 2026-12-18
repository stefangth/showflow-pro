import { preflight, json } from "../_shared/http.ts";
import { requireCronOrRole } from "../_shared/auth.ts";
import { emailWasSent, realDeps, type Deps } from "../_shared/deps.ts";
import { getActiveOrgs, resolveOrgSetting, BOOKING_ENGINE_DEFAULTS, type ActiveOrg } from "../_shared/settings.ts";
import { hourIn } from "../_shared/timeZones.ts";
import { formatDeadline, orgZoneOf, recipientZones } from "../_shared/zones.ts";
import { resolveOrgLocale } from "../_shared/orgLocale.ts";
import { formatDateLabel, orgDateFormat, recipientFormats } from "../_shared/dateFormats.ts";
import { filterEntitledOrgs } from "../_shared/entitlements.ts";
import { resolveContactEmail, resolveAccountDisplayName } from "../_shared/identity.ts";
import { resolveBookingFlow, referenceLabel } from "../_shared/bookingFlow.ts";
import type { ArtistJoin } from "../_shared/rows.ts";

/** Mirrors the pending-bookings select below (NOT _shared/rows.ts DueBookingRow:
 *  this select has no offer_expires_at and its show_dates join selects
 *  cities(name) instead of show_id/city_id). */
interface PendingBookingRow {
  id: string
  artist_id: string
  artists: ArtistJoin | null
  show_dates: {
    date: string
    shows: { program: string | null; sub_program: string | null } | null
    cities: { name: string } | null
    custom: Record<string, unknown> | null
  } | null
}

/**
 * Daily offer digest (hourly cron). Digest-mode orgs are processed only when
 * their own offer_digest_hour_berlin matches the current hour in the org's
 * workspace time zone (organizations.time_zone, default Europe/Berlin; the key
 * keeps its old name because it is stored data);
 * immediate-delivery orgs are processed on every run with no hour gate, so a
 * suggested booking left unstamped by a switch from digest to immediate mode
 * still gets emailed and stamped promptly instead of waiting on the
 * configured hour. Direct-booking orgs (artist_acceptance false) never create
 * suggested offers, so they are skipped once the flow is resolved. For every
 * org that is processed: group that org's undigested suggested offers by
 * artist, send one email per artist (rendered with the org's email
 * overrides), then stamp digest_sent_at plus offer_expires_at. The answer-by
 * line in each email is in the recipient's own zone (profile zone, else
 * detected device zone, else the workspace zone; see _shared/zones.ts).
 * Auth: X-Cron-Secret (pg_cron) or admin/producer JWT.
 */
export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight();
  const admin = deps.admin;

  const auth = await requireCronOrRole(deps, req, ["admin", "producer"]);
  if (!auth.ok) return auth.response;

  const now = deps.now();

  let orgs: ActiveOrg[];
  try {
    // Module gate: only orgs entitled to booking_flow ever enter the loop below —
    // an unentitled org gets no offer digests at all, not just a hour-gate skip.
    // filterEntitledOrgs is a single batched org_entitlements read, not a per-org RPC.
    orgs = await filterEntitledOrgs(admin, await getActiveOrgs(admin), 'booking_flow');
  } catch (e) {
    console.error('send-offer-digest: failed to fetch active orgs', { error: (e as Error).message });
    return json({ error: 'failed to fetch active orgs' }, 500);
  }
  let digestsSent = 0;
  const processedOrgs: string[] = [];

  for (const org of orgs) {
    const orgZone = orgZoneOf(org);
    // Resolve the booking flow BEFORE the hour gate, because offer_delivery decides
    // whether the hour gate even applies: digest-mode orgs still wait for their own
    // offer_digest_hour_berlin, same as always, while immediate-delivery orgs are
    // not gated on the hour at all. Immediate-delivery orgs already email each
    // freshly-offered artist at open (see open-offer-tier); this cron's only job
    // for them is to flush any suggested booking left unstamped by a mid-flight
    // switch from digest to immediate mode, so it runs on every invocation and the
    // unstamped-bookings query below naturally becomes a no-op once that backlog
    // clears.
    // A per-org booking-flow read failure must not abort the other orgs' digests
    // (mirrors the settings-read guards below).
    let flow: Awaited<ReturnType<typeof resolveBookingFlow>>;
    try {
      flow = await resolveBookingFlow(admin, org.id);
    } catch (e) {
      console.error('send-offer-digest: booking flow read failed', { org: org.id, error: (e as Error).message });
      continue;
    }
    // Booking flow off for this org: the engine is paused, so send no offer digest.
    if (!flow.active) continue;
    const isImmediate = flow.offer_delivery === 'immediate';

    // A per-org settings read failure must not abort the other orgs' digests.
    let offerWindowHours: number;
    if (!isImmediate) {
      let targetHour: number;
      try {
        targetHour = await resolveOrgSetting<number>(admin, org.id, 'offer_digest_hour_berlin', BOOKING_ENGINE_DEFAULTS.offer_digest_hour_berlin);
      } catch (e) {
        console.error('send-offer-digest: settings read failed', { org: org.id, error: (e as Error).message });
        continue;
      }
      // The configured hour is in the workspace zone (DST-safe: hourIn reads the
      // wall clock of `now` in that zone, so 19:00 Berlin is 18:00Z in winter and
      // 17:00Z in summer, and a London org's 19:00 is 19:00Z in winter).
      if (hourIn(orgZone, now) !== targetHour) continue;
    }
    processedOrgs.push(org.id);

    // Direct-booking orgs (artist_acceptance false) never create suggested offers
    // to begin with, so there is nothing for this cron to send.
    if (!flow.artist_acceptance) continue;

    // Resolve the org's reference-field display once per org (mirrors open-offer-tier).
    let customFieldKey: string | null = null;
    if (flow.reference_field.source === 'custom' && flow.reference_field.custom_field_id) {
      const { data: def } = await admin
        .from('custom_field_definitions').select('key')
        .eq('id', flow.reference_field.custom_field_id).maybeSingle();
      customFieldKey = (def as { key: string } | null)?.key ?? null;
    }

    try {
      offerWindowHours = await resolveOrgSetting<number>(admin, org.id, 'offer_response_window_hours', BOOKING_ENGINE_DEFAULTS.offer_response_window_hours);
    } catch (e) {
      console.error('send-offer-digest: settings read failed', { org: org.id, error: (e as Error).message });
      continue;
    }
    // Per-org locale (entitlement-gated) so the expiry timestamp embedded in the
    // now-German-capable digest matches the rest of the email's language.
    const locale = await resolveOrgLocale(admin, org.id);
    const offerExpiresAt = new Date(now.getTime() + offerWindowHours * 60 * 60 * 1000);

    const { data: pendingBookings, error: queryErr } = await admin
      .from('bookings')
      .select(`
        id,
        artist_id,
        artists ( id, name, email, user_id ),
        show_dates ( date, shows ( program, sub_program ), cities ( name ), custom )
      `)
      .eq('org_id', org.id)
      .eq('status', 'suggested')
      .is('digest_sent_at', null)
      .or(`offer_expires_at.is.null,offer_expires_at.gt.${now.toISOString()}`);

    if (queryErr) { console.error('send-offer-digest: query error', { org: org.id, error: queryErr.message }); continue; }
    if (!pendingBookings || pendingBookings.length === 0) continue;
    const pendingRows = (pendingBookings ?? []) as unknown as PendingBookingRow[];

    // ADR-0011: registered artists are addressed at their login (auth) email; the
    // booking email is the fallback (and the only address an unregistered artist has).
    const userIds = [...new Set(
      pendingRows.map((b) => b.artists?.user_id).filter((id): id is string => !!id),
    )];
    const byUser = new Map<string, { email: string | null; display_name: string | null }>();
    if (userIds.length > 0) {
      const { data: contacts, error: contactsErr } = await admin.rpc('resolve_user_contacts', { p_user_ids: userIds });
      if (contactsErr) {
        // Non-fatal: fall back to booking emails for this org's artists.
        console.error('send-offer-digest: resolve_user_contacts failed', { org: org.id, error: contactsErr.message });
      } else {
        for (const c of (contacts ?? []) as Array<{ user_id: string; email: string | null; display_name: string | null }>) {
          byUser.set(c.user_id, { email: c.email, display_name: c.display_name });
        }
      }
    }

    // The answer-by deadline is a personal moment: each registered artist sees it in
    // their own zone; an artist with no account sees the workspace zone.
    const zoneByUser = await recipientZones(admin, userIds, orgZone);
    // Dates and times are written in each recipient's format (their choice, else the workspace's).
    const workspaceFormat = await orgDateFormat(admin, org.id);
    const formatByUser = await recipientFormats(admin, userIds, workspaceFormat);

    type GroupedEntry = { recipientEmail: string; displayName: string; bookingIds: string[]; offers: Array<{ show: string; date: string; city: string; expires: string; label: string }> };
    const grouped = new Map<string, GroupedEntry>();
    for (const b of pendingRows) {
      const artist = b.artists;
      const acct = artist?.user_id ? byUser.get(artist.user_id) : undefined;
      const recipientEmail = resolveContactEmail({ authEmail: acct?.email, bookingEmail: artist?.email });
      if (!recipientEmail) continue;
      const sd = b.show_dates;
      const program = sd?.shows?.program;
      const subProgram = sd?.shows?.sub_program;
      const show = program ? (subProgram ? `${program} — ${subProgram}` : program) : 'Unknown show';
      const label = referenceLabel({
        reference: flow.reference_field,
        show: sd?.shows ?? null,
        custom: sd?.custom ?? null,
        customFieldKey,
      });
      if (!grouped.has(b.artist_id)) {
        grouped.set(b.artist_id, { recipientEmail, displayName: resolveAccountDisplayName({ displayName: acct?.display_name, artistName: artist?.name }), bookingIds: [], offers: [] });
      }
      const entry = grouped.get(b.artist_id)!;
      entry.bookingIds.push(b.id);
      const recipientZone = (artist?.user_id ? zoneByUser.get(artist.user_id) : undefined) ?? orgZone;
      const recipientFormat = (artist?.user_id ? formatByUser.get(artist.user_id) : undefined) ?? workspaceFormat;
      entry.offers.push({
        show,
        date: sd?.date ? formatDateLabel(sd.date, locale, recipientFormat) : '—',
        city: sd?.cities?.name ?? '—',
        expires: formatDeadline(offerExpiresAt, recipientZone, locale, recipientFormat),
        label,
      });
    }

    for (const [artistId, entry] of grouped) {
      try {
        const result = await deps.sendEmail({
          template_name: 'artist-offer-digest',
          recipient_email: entry.recipientEmail,
          org_id: org.id,
          locale,
          templateData: { displayName: entry.displayName, offers: entry.offers },
          idempotency_key: `offer-digest-${org.id}-${artistId}-${now.toISOString().slice(0, 13)}`,
        });
        // Only stamp digest_sent_at + offer_expires_at when the email ACTUALLY sent.
        // A failed send (Resend outage) or a legitimately-skipped one (suppressed address /
        // preference-disabled) returns success:false — do NOT start the expiry clock, or the
        // offer would be silently cancelled by expire-offers for a mail the artist never got.
        // The offer stays pending (digest_sent_at null) and is retried on the next run; the
        // artist still sees it in the in-app offer list.
        if (!emailWasSent(result)) {
          console.warn('send-offer-digest: email not sent — leaving offer pending (no stamp)', {
            org: org.id, artistId, error: result.error ?? null,
            reason: (result.data as { reason?: unknown } | null)?.reason ?? null,
          });
          continue;
        }
        const { error: stampErr } = await admin
          .from('bookings')
          .update({ digest_sent_at: now.toISOString(), offer_expires_at: offerExpiresAt.toISOString() })
          .in('id', entry.bookingIds);
        if (stampErr) { console.error('send-offer-digest: stamp failed — will re-send next run', { org: org.id, artistId, error: stampErr.message }); continue; }
        digestsSent += 1;
      } catch (e) {
        console.error('send-offer-digest: email send failed', { org: org.id, artistId, error: (e as Error).message });
      }
    }
  }

  if (processedOrgs.length === 0) {
    return json({ skipped: true, reason: `No active org has its digest hour at ${now.toISOString().slice(11, 16)}Z in its workspace time zone` });
  }
  return json({ digests_sent: digestsSent });
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
