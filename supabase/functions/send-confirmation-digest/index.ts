import { preflight, json } from "../_shared/http.ts";
import { requireCronOrRole } from "../_shared/auth.ts";
import { emailWasSent, realDeps, type Deps } from "../_shared/deps.ts";
import { getActiveOrgs, resolveOrgSetting, BOOKING_ENGINE_DEFAULTS, type ActiveOrg } from "../_shared/settings.ts";
import { hourIn } from "../_shared/timeZones.ts";
import { orgZoneOf } from "../_shared/zones.ts";
import { resolveOrgLocale } from "../_shared/orgLocale.ts";
import { formatDateLabel, orgDateFormat, recipientFormats } from "../_shared/dateFormats.ts";
import { filterEntitledOrgs } from "../_shared/entitlements.ts";
import { resolveContactEmail, resolveAccountDisplayName } from "../_shared/identity.ts";
import { coalesceChangeRows, describeDateChanges, type ChangeLogRow } from "../_shared/scheduleChanges.ts";
import { resolveBookingFlow, referenceLabel } from "../_shared/bookingFlow.ts";
import type { ArtistJoin } from "../_shared/rows.ts";

const ACTIVE_BOOKING_STATUSES = ["suggested", "soft_booked", "confirmed"];

/** Mirrors the newly-confirmed-bookings select in handle(). */
interface ConfirmedBookingRow {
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

/** Mirrors the show_date_change_log select in handle(); the scalar columns
 *  carry the same types as _shared/scheduleChanges.ts ChangeLogRow. */
interface ChangeLogJoinRow {
  id: string
  show_date_id: string
  change_type: ChangeLogRow["change_type"]
  session_slot: number | null
  old_value: string | null
  new_value: string | null
  created_at: string
  show_dates: {
    date: string
    status: string
    cancellation_reason: string | null
    shows: { program: string | null; sub_program: string | null } | null
    cities: { name: string } | null
  } | null
}

/** Mirrors the per-affected-date bookings select in handle(). */
interface ChangeBookingRow {
  id: string
  artist_id: string
  show_date_id: string
  status: string
  cancellation_reason: string | null
  artists: ArtistJoin | null
}

interface NotificationInsertRow {
  org_id: string
  user_id: string
  type: string
  title: string
  message: string
  related_entity_id?: string | null
  related_entity_type?: string | null
}

/**
 * Daily confirmation digest (hourly cron). For each ACTIVE org whose
 * confirmation_digest_hour_berlin matches the current hour in the org's
 * workspace time zone (organizations.time_zone, default Europe/Berlin; the key
 * keeps its old name because it is stored data): create
 * in-app schedule_change notifications for registered artists (newly-confirmed
 * bookings folded with undigested schedule changes, cancellation / per-session
 * add/remove/retime, on dates the artist is booked on) and consume the
 * matching show_date_change_log rows. That in-app step is the reliable
 * delivery channel and always runs once an org matches the hour gate,
 * regardless of the org's flow settings. Only THEN, and only when the org's
 * booking_flow.confirmation_digest is on, does the function send one
 * best-effort email per artist folding the same bookings and changes;
 * confirmation_digest is an email-only opt-out, so turning it off skips just
 * that email loop, never the in-app notifications. It is NOT gated on
 * artist_acceptance: direct-booking orgs have no offer/accept stage, so this
 * digest is their only booking notification.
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
    // an unentitled org gets no confirmation digests (email or in-app) at all.
    // filterEntitledOrgs is a single batched org_entitlements read, not a per-org RPC.
    orgs = await filterEntitledOrgs(admin, await getActiveOrgs(admin), 'booking_flow');
  } catch (e) {
    console.error('send-confirmation-digest: failed to fetch active orgs', { error: (e as Error).message });
    return json({ error: 'failed to fetch active orgs' }, 500);
  }
  let digestsSent = 0;
  const processedOrgs: string[] = [];

  for (const org of orgs) {
    let targetHour: number;
    try {
      targetHour = await resolveOrgSetting<number>(admin, org.id, 'confirmation_digest_hour_berlin', BOOKING_ENGINE_DEFAULTS.confirmation_digest_hour_berlin);
    } catch (e) {
      console.error('send-confirmation-digest: settings read failed', { org: org.id, error: (e as Error).message });
      continue;
    }
    // The configured hour is in the workspace zone; hourIn is DST-safe.
    if (hourIn(orgZoneOf(org), now) !== targetHour) continue;
    processedOrgs.push(org.id);

    // Resolve the org's booking flow. confirmation_digest is an EMAIL-ONLY opt-out: it
    // gates the per-artist email loop below and NOTHING else. The in-app schedule_change
    // notifications and the digested_at / change-log consumption are the RELIABLE delivery
    // channel for cancellations/retimes and must run for every processed org regardless of
    // this toggle (the UI labels it "Daily summary email to newly confirmed artists", an
    // email-only opt-out). Direct-booking orgs (artist_acceptance:false) are not gated at
    // all: with no offer/accept stage this digest is the artist's only notification.
    // A per-org booking-flow read failure must not abort the other orgs' digests
    // (mirrors the settings-read guard above).
    let flow: Awaited<ReturnType<typeof resolveBookingFlow>>;
    try {
      flow = await resolveBookingFlow(admin, org.id);
    } catch (e) {
      console.error('send-confirmation-digest: booking flow read failed', { org: org.id, error: (e as Error).message });
      continue;
    }

    // Booking flow off for this org: the engine is paused, so send no confirmation digest
    // (this overrides the usual "direct-booking orgs are not gated" note when the flow is off).
    if (!flow.active) continue;

    // Resolve the org's reference-field display once per org (mirrors send-offer-digest).
    let customFieldKey: string | null = null;
    if (flow.reference_field.source === 'custom' && flow.reference_field.custom_field_id) {
      const { data: def } = await admin
        .from('custom_field_definitions').select('key')
        .eq('id', flow.reference_field.custom_field_id).maybeSingle();
      customFieldKey = (def as { key: string } | null)?.key ?? null;
    }

    // ── Source 1: newly-confirmed bookings ──
    const { data: confirmedRaw, error: queryErr } = await admin
      .from('bookings')
      .select(`
        id,
        artist_id,
        artists ( id, name, email, user_id ),
        show_dates ( date, shows ( program, sub_program ), cities ( name ), custom )
      `)
      .eq('org_id', org.id)
      .eq('status', 'confirmed')
      .is('confirmation_digest_sent_at', null);
    if (queryErr) { console.error('send-confirmation-digest: query error', { org: org.id, error: queryErr.message }); continue; }

    // ── Source 2: undigested schedule changes ──
    const { data: changeRaw, error: changeErr } = await admin
      .from('show_date_change_log')
      .select(`
        id, show_date_id, change_type, session_slot, old_value, new_value, created_at,
        show_dates ( date, status, cancellation_reason, shows ( program, sub_program ), cities ( name ) )
      `)
      .eq('org_id', org.id)
      .is('digested_at', null);
    if (changeErr) { console.error('send-confirmation-digest: change-log query error', { org: org.id, error: changeErr.message }); continue; }

    const confirmed = (confirmedRaw ?? []) as unknown as ConfirmedBookingRow[];
    const changeRows = (changeRaw ?? []) as unknown as ChangeLogJoinRow[];
    if (confirmed.length === 0 && changeRows.length === 0) continue;

    // Show context per show_date (every row for a date joins to its current row).
    const dateContext = new Map<string, { show: string; date: string; city: string; reason: string | null }>();
    for (const r of changeRows) {
      const sd = r.show_dates;
      const program = sd?.shows?.program;
      const subProgram = sd?.shows?.sub_program;
      const show = program ? (subProgram ? `${program} — ${subProgram}` : program) : 'Unknown show';
      dateContext.set(r.show_date_id, { show, date: sd?.date ?? '—', city: sd?.cities?.name ?? '—', reason: sd?.cancellation_reason ?? null });
    }

    const coalesced = coalesceChangeRows(changeRows.map((r): ChangeLogRow => ({
      id: r.id, show_date_id: r.show_date_id, change_type: r.change_type,
      session_slot: r.session_slot, old_value: r.old_value, new_value: r.new_value, created_at: r.created_at,
    })));

    // Recipients per affected date (one bookings query, partitioned in JS).
    const affectedDateIds = coalesced.map((c) => c.showDateId);
    let changeBookings: ChangeBookingRow[] = [];
    if (affectedDateIds.length > 0) {
      const { data } = await admin
        .from('bookings')
        .select('id, artist_id, show_date_id, status, cancellation_reason, artists ( id, name, email, user_id )')
        .eq('org_id', org.id)
        .in('show_date_id', affectedDateIds);
      changeBookings = (data ?? []) as unknown as ChangeBookingRow[];
    }
    const bookingsByDate = new Map<string, ChangeBookingRow[]>();
    for (const b of changeBookings) {
      const list = bookingsByDate.get(b.show_date_id);
      if (list) list.push(b); else bookingsByDate.set(b.show_date_id, [b]);
    }

    // ── ADR-0011: resolve login-first contacts for every artist across BOTH sources ──
    const userIds = [...new Set([
      ...confirmed.map((b) => b.artists?.user_id),
      ...changeBookings.map((b) => b.artists?.user_id),
    ].filter((id: unknown): id is string => !!id))];
    const byUser = new Map<string, { email: string | null; display_name: string | null }>();
    if (userIds.length > 0) {
      const { data: contacts, error: contactsErr } = await admin.rpc('resolve_user_contacts', { p_user_ids: userIds });
      if (contactsErr) console.error('send-confirmation-digest: resolve_user_contacts failed', { org: org.id, error: contactsErr.message });
      else for (const c of (contacts ?? []) as Array<{ user_id: string; email: string | null; display_name: string | null }>) byUser.set(c.user_id, { email: c.email, display_name: c.display_name });
    }

    // Dates and times are written in each recipient's format (their choice, else the
    // workspace's), in the workspace language the email renders in.
    const locale = await resolveOrgLocale(admin, org.id).catch(() => 'en' as const);
    const workspaceFormat = await orgDateFormat(admin, org.id);
    const formatByUser = await recipientFormats(admin, userIds, workspaceFormat);
    const formatFor = (artist: ArtistJoin | null) =>
      (artist?.user_id ? formatByUser.get(artist.user_id) : undefined) ?? workspaceFormat;
    const dateFor = (date: string, artist: ArtistJoin | null) =>
      date === '—' ? date : formatDateLabel(date, locale, formatFor(artist));

    type GroupedEntry = {
      recipientEmail: string; displayName: string;
      bookingIds: string[];
      bookings: Array<{ show: string; date: string; city: string; label: string }>;
      scheduleChanges: Array<{ show: string; date: string; city: string; changes: string }>;
      cancellations: Array<{ show: string; date: string; city: string; reason: string | null }>;
    };
    const grouped = new Map<string, GroupedEntry>();
    const ensureEntry = (artistId: string, artist: ArtistJoin | null): GroupedEntry | null => {
      const acct = artist?.user_id ? byUser.get(artist.user_id) : undefined;
      const recipientEmail = resolveContactEmail({ authEmail: acct?.email, bookingEmail: artist?.email });
      if (!recipientEmail) return null;
      let entry = grouped.get(artistId);
      if (!entry) {
        entry = {
          recipientEmail,
          displayName: resolveAccountDisplayName({ displayName: acct?.display_name, artistName: artist?.name }),
          bookingIds: [], bookings: [], scheduleChanges: [], cancellations: [],
        };
        grouped.set(artistId, entry);
      }
      return entry;
    };

    // Confirmations
    for (const b of confirmed) {
      const entry = ensureEntry(b.artist_id, b.artists);
      if (!entry) continue;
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
      entry.bookingIds.push(b.id);
      entry.bookings.push({ show, date: dateFor(sd?.date ?? '—', b.artists), city: sd?.cities?.name ?? '—', label });
    }

    // Schedule changes + in-app notifications
    const notificationRows: NotificationInsertRow[] = [];
    for (const c of coalesced) {
      const ctx = dateContext.get(c.showDateId) ?? { show: 'Unknown show', date: '—', city: '—', reason: null };
      const dateBookings = bookingsByDate.get(c.showDateId) ?? [];
      const recipients = c.cancelled
        ? dateBookings.filter((b) => b.status === 'cancelled' && b.cancellation_reason === 'date_cancelled')
        : dateBookings.filter((b) => ACTIVE_BOOKING_STATUSES.includes(b.status));
      for (const b of recipients) {
        const entry = ensureEntry(b.artist_id, b.artists);
        if (entry) {
          if (c.cancelled) entry.cancellations.push({ show: ctx.show, date: dateFor(ctx.date, b.artists), city: ctx.city, reason: ctx.reason });
          else entry.scheduleChanges.push({ show: ctx.show, date: dateFor(ctx.date, b.artists), city: ctx.city, changes: describeDateChanges(c, formatFor(b.artists)) });
        }
        // In-app for registered artists only (the reliable channel — created before email).
        if (b.artists?.user_id) {
          notificationRows.push({
            org_id: org.id,
            user_id: b.artists.user_id,
            type: 'schedule_change',
            title: c.cancelled ? 'Booking cancelled' : 'Schedule change',
            message: c.cancelled
              ? `Your booking for ${ctx.show} on ${dateFor(ctx.date, b.artists)} was cancelled.`
              : `${ctx.show} on ${dateFor(ctx.date, b.artists)}: ${describeDateChanges(c, formatFor(b.artists))}`,
            related_entity_type: 'show_date',
            related_entity_id: c.showDateId,
          });
        }
      }
    }
    // In-app notifications are the RELIABLE delivery channel for schedule changes (the
    // change-log's "send"). Track whether that delivery succeeded — the change-log stamp
    // below gates on it (C4): if the insert fails, do NOT consume the change rows, so the
    // next run retries them instead of silently dropping the notifications.
    let inAppDelivered = true;
    if (notificationRows.length > 0) {
      const { error: notifErr } = await admin.from('notifications').insert(notificationRows);
      if (notifErr) {
        inAppDelivered = false;
        console.error('send-confirmation-digest: notification insert failed', { org: org.id, error: notifErr.message });
      }
    }

    // Consume the change log NOW — right after in-app delivery (the reliable channel) and
    // BEFORE the best-effort email loop. The email loop makes N external calls and is the
    // likeliest place to time out; stamping first stops a same-hour retry from re-inserting
    // duplicate schedule_change notifications (email dedup is handled by idempotency_key).
    // Net: change rows are consumed once notified in-app — but ONLY when that in-app insert
    // actually succeeded (C4). A failed insert leaves digested_at null so the rows retry.
    const consumedChangeIds = changeRows.map((r) => r.id);
    if (consumedChangeIds.length > 0 && inAppDelivered) {
      const { error: digestStampErr } = await admin
        .from('show_date_change_log')
        .update({ digested_at: now.toISOString() })
        .in('id', consumedChangeIds);
      if (digestStampErr) console.error('send-confirmation-digest: change-log stamp failed', { org: org.id, error: digestStampErr.message });
    } else if (consumedChangeIds.length > 0) {
      console.warn('send-confirmation-digest: in-app delivery failed — NOT consuming change log (will retry)', { org: org.id, count: consumedChangeIds.length });
    }

    // Cancellation notices only: stamp show_dates.cast_notified_at for every date
    // whose 'cancelled' change was just delivered above, mirroring notify-cast's
    // manual "Notify cast" stamp. Without this, a cancelled date left un-worked
    // until this 20:00 digest gets its notice but never leaves the "Needs you"
    // cancelled queue (it classifies on cast_notified_at IS NULL) — and a producer
    // who later clicks the queue's own Notify cast double-notifies the same
    // artists. Gated on inAppDelivered (same as the digested_at stamp above): if
    // the notification insert failed, leave cast_notified_at null so both the
    // change log and the queue retry next run instead of marking a cast "notified"
    // for a notice that was never actually delivered. Does NOT touch show_dates
    // for a plain confirmation digest (no cancellation involved).
    const cancelledDateIds = [...new Set(coalesced.filter((c) => c.cancelled).map((c) => c.showDateId))];
    if (cancelledDateIds.length > 0 && inAppDelivered) {
      const { error: castNotifiedErr } = await admin
        .from('show_dates')
        .update({ cast_notified_at: now.toISOString() })
        .in('id', cancelledDateIds);
      if (castNotifiedErr) console.error('send-confirmation-digest: cast_notified_at stamp failed', { org: org.id, error: castNotifiedErr.message });
    }

    // EMAIL SEND: the ONLY section confirmation_digest gates (see the flow-resolve comment
    // above). Everything up to here (in-app schedule_change notifications + change-log
    // consumption) already ran unconditionally. One email per artist (confirmations +
    // schedule changes folded). Best-effort.
    if (flow.confirmation_digest) {
      for (const [artistId, entry] of grouped) {
        try {
          const result = await deps.sendEmail({
            template_name: 'artist-confirmation-digest',
            recipient_email: entry.recipientEmail,
            org_id: org.id,
            templateData: {
              displayName: entry.displayName,
              bookings: entry.bookings,
              scheduleChanges: entry.scheduleChanges,
              cancellations: entry.cancellations,
            },
            idempotency_key: `confirmation-digest-${org.id}-${artistId}-${now.toISOString().slice(0, 13)}`,
          });
          // Only stamp confirmation_digest_sent_at when the email ACTUALLY sent (C4). A failed
          // send (Resend outage) or a legitimately-skipped one (suppressed / pref-disabled)
          // returns success:false, leave the stamp null so the confirmation is retried next
          // run instead of being marked "sent" for a mail the artist never received. (Schedule
          // changes are still delivered in-app above, independent of this email.)
          if (!emailWasSent(result)) {
            console.warn('send-confirmation-digest: email not sent, not stamping confirmation', {
              org: org.id, artistId, error: result.error ?? null,
              reason: (result.data as { reason?: unknown } | null)?.reason ?? null,
            });
            continue;
          }
          if (entry.bookingIds.length > 0) {
            const { error: stampErr } = await admin
              .from('bookings')
              .update({ confirmation_digest_sent_at: now.toISOString() })
              .in('id', entry.bookingIds);
            if (stampErr) console.error('send-confirmation-digest: stamp failed', { org: org.id, artistId, error: stampErr.message });
          }
          digestsSent += 1;
        } catch (e) {
          console.error('send-confirmation-digest: email send failed', { org: org.id, artistId, error: (e as Error).message });
        }
      }
    }
  }

  if (processedOrgs.length === 0) {
    return json({ skipped: true, reason: `No active org has its confirmation digest hour at ${now.toISOString().slice(11, 16)}Z in its workspace time zone` });
  }
  return json({ digests_sent: digestsSent });
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
