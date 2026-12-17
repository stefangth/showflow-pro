// What the three timing numbers actually do once the admin stops editing them.
//
// The setup rail's timing panel asks for a window and two daily send hours and then falls
// silent, so the numbers read as configuration rather than as a schedule that runs. Two
// sentences turn them back into the consequence: `timingScopeNote`, which is true under
// every flow and so always renders, and `describeTonight`, which states the schedule and
// falls silent whenever it cannot. The bounds both of them and TimingStep's save guard
// judge a value by live here too.
//
// They take the whole flow, not one boolean, on purpose: three flow fields decide whether
// each clause is true, and the panel that renders these sentences also renders
// `RehearsalBlock` four rows below, which narrates the same pipeline from the same flow.
// Reading the same shapes (`BookingFlow` + `FlowTimes`) as `inPracticeRows` /
// `flowPreviewRows` is what keeps those from contradicting each other.
//
// One division of labour between them: `timingScopeNote` says that the hour fields are
// in the WORKSPACE time zone (the digest functions gate on `hourIn(org.time_zone, now)`),
// and `describeTonight` states each clock time with that zone's city ("19:00 Berlin
// time", via `workspaceTime`). Both halves are pinned in timingCopy.test.ts.

import type { TFunction } from "i18next";
import { workspaceTime, type BookingFlow, type FlowTimes } from "@/lib/bookingFlow";
import { DEFAULT_TIME_ZONE, zoneCity } from "@/lib/timeZones";

type BookingT = TFunction<"bookingCopy">;

/** The flow fields that change what is true about the coming night. */
export type TonightFlow = Pick<
  BookingFlow,
  "active" | "artist_acceptance" | "offer_delivery" | "confirmation_digest"
>;

/**
 * The saveable range for the two daily send hours (workspace zone). Exported because TimingStep's save
 * guard and the sentences below have to agree: a narrative describing a schedule the org
 * cannot save, or a save that accepts hours the narrative refuses, is one bug seen from
 * two sides. A cleared input arrives as NaN, which every check here rejects.
 */
export const isValidDigestHour = (h: number) => Number.isInteger(h) && h >= 0 && h <= 23;

/** The saveable offer response window. 0 is excluded on purpose: the engine acts on it,
 *  and an offer with a 0 hour window expires the instant it opens. */
export const isValidWindowHours = (h: number) => Number.isInteger(h) && h >= 1;

/** The one message stating those bounds, kept next to the bounds themselves. */
export function timingBoundsError(t: BookingT): string {
  return t("timingCopy.boundsError");
}

/**
 * The time zone line to append to a finished sentence on a surface with no scope note, or
 * `null` when the sentence needs none.
 *
 * `null` when the sentence states no clock time at all: an immediate-delivery org with the
 * confirmation digest off is told "asks email straight away. Artists get 48 hours to
 * answer", where the only number is an elapsed duration. A zone note there answers a
 * question the sentence never raised. Also `null` when every clock time already carries the
 * zone's city, which is what `describeTonight` produces via `workspaceTime`.
 */
export function zoneNoteFor(line: string, zone: string, t: BookingT): string | null {
  if (!/\d{2}:\d{2}/.test(line)) return null;
  const city = zoneCity(zone);
  if (line.includes(city)) return null;
  return t("timingCopy.zoneNote", { city });
}

/**
 * What the confirmation hour still does once the confirmation DIGEST is switched off, which
 * is the one clause on this panel that is easiest to get wrong.
 *
 * `send-confirmation-digest` gates its per-artist email loop on `flow.confirmation_digest`
 * and nothing else. The in-app `schedule_change` notification insert and the
 * `show_date_change_log.digested_at` stamp both sit ABOVE that check, so they run for every
 * active, entitled org whose `confirmation_digest_hour_berlin` matches the current Berlin
 * hour, and they are not gated on `artist_acceptance` either. That is exactly why an earlier
 * version of this note was wrong to tell a direct-book org with the digest off that "none of
 * these hours change anything": the field it called dead is the one that decides when a
 * cancellation or a retime reaches a booked artist, up to a day later than the admin thinks.
 *
 * "Booked artists" and "in the app" are both literal, and neither word is padding. The
 * insert only covers artists holding a booking on the changed date (an active one, or the
 * one cancelled with the date) who also have an account, since it keys on
 * `b.artists?.user_id`. And what arrives at this hour is the NOTIFICATION: the change itself
 * is live in their schedule the moment it is saved, so "sees the change" would be wrong
 * where "is notified" is right.
 *
 * The string lives at `timingCopy.scope.confirmationHourStillLive`.
 */

/** The two fields a direct-book org can edit all day without changing anything.
 *  The string lives at `timingCopy.scope.directBookDeadFields`. */

/**
 * The one line this panel can always print, whatever the flow.
 *
 * It replaces a fixed helper line that described the classic digest deadline as universal.
 * That line contradicted `describeTonight` at an immediate-delivery org (which mails at
 * tier open, never at the digest hour) and, worse, stood alone at a direct-book org, where
 * `describeTonight` deliberately says nothing: the only sentence on the panel described a
 * pipeline the org does not run.
 *
 * Takes no times: everything here is true of the flow alone, so it renders before the
 * org's hours have loaded and never has to guess at a value.
 *
 * Every branch opens with the zone line, and that is load-bearing rather than decorative:
 * this is the only line the panel always prints, so it is where the three hour inputs are
 * tied to the workspace time zone (the clock times in `describeTonight` name its city).
 */
export function timingScopeNote(flow: TonightFlow | null | undefined, t: BookingT): string {
  const ZONE = t("timingCopy.scope.workspaceZone");
  // Unknown flow: state only the timezone. Same rule as describeTonight, which refuses to
  // narrate a flow it has not read rather than assume the classic one.
  if (!flow) return ZONE;
  // The "off" preset. Both readers of these three keys (send-offer-digest,
  // send-confirmation-digest) `continue` past a paused org, so hours saved on this panel
  // change nothing until the flow is switched back on.
  //
  // Scoped to THESE FIELDS rather than to the product. An unqualified "nothing is sent" is
  // false and reads as the whole app to a first-run admin: hire-order issue mail, org
  // invitations and chat notifications all keep going out while the booking flow is off.
  if (flow.active === false) {
    return `${ZONE} ${t("timingCopy.scope.offNote")}`;
  }
  const parts = [ZONE];
  if (!flow.artist_acceptance) {
    // Direct book: no tier is ever opened, so two of the three fields on this panel are
    // dead settings. The third still runs, but only while the confirmation digest is on.
    // Which field is live, not what it is set to: this note takes no times so that it can
    // render before the org's hours load, and `describeTonight` states the hour below it.
    //
    // "Change nothing" is a claim about these two FIELDS, and it was checked against every
    // reader of both keys rather than assumed. `offer_response_window_hours` is read in
    // exactly two places, `open-offer-tier/index.ts` (immediate delivery) and
    // `send-offer-digest/index.ts`; `offer_digest_hour_berlin` only in the latter. Both
    // functions bail on `!flow.artist_acceptance` (open-offer-tier ~L106,
    // send-offer-digest ~L103) before either value can act, so editing them here is inert
    // for this org.
    //
    // Note what this deliberately does NOT claim: that no offer is still in flight. An org
    // that switched away from offers with a tier open still has pending rows, and
    // `expire_soft_bookings()` is gated on the booking_flow ENTITLEMENT only, so they do
    // still expire. That is driven by each booking's stamped `offer_expires_at`, not by
    // this field, so re-reading the window here would not move those deadlines. Narrating
    // them is also not this function's job: it takes no times and no tier data on purpose,
    // and a sentence about leftover offers would be a puzzle for the many direct-book orgs
    // that never ran a tier at all.
    parts.push(t("timingCopy.scope.directBookDeadFields"));
    // The contrast, but only where it is the whole truth. With the digest ON the third
    // field's job is stated by `describeTonight` right underneath ("the confirmation digest
    // at 20:00"), so this names it live and stops.
    if (flow.confirmation_digest) parts.push(t("timingCopy.scope.onlyConfirmationLive"));
  }
  // Digest off, under EITHER flow: the panel would otherwise leave the "Confirmations"
  // input unexplained (describeTonight drops its confirmation clause with the digest off,
  // and for a direct-book org falls silent entirely) while that hour still times the in-app
  // schedule-change notifications. See CONFIRMATION_HOUR_STILL_LIVE for the code path.
  if (!flow.confirmation_digest) parts.push(t("timingCopy.scope.confirmationHourStillLive"));
  return parts.join(" ");
}

/**
 * One sentence describing what the engine will do, from the live field values, or `null`
 * when there is nothing true to say.
 *
 * `null` in these cases:
 *  - the flow has not been read yet. The caller's flow query resolves after first paint,
 *    and substituting a default would narrate the classic digest pipeline at a direct-book
 *    or paused org until the real row lands. Every other branch here can only fall silent;
 *    this is the one that could state something false, so the unknown flow is refused
 *    rather than defaulted.
 *  - `active` is false. The "off" preset pauses the whole flow, and every digest function
 *    skips a paused org, so nothing at all goes out.
 *  - `artist_acceptance` is false AND the confirmation digest is off. That org opens no
 *    tier, so it has no offer digest and no response window to narrate, and no confirmation
 *    mail either. Its confirmation HOUR is not dead (it still times the in-app
 *    schedule-change notifications), but that is a fact about the field rather than a
 *    schedule, so `timingScopeNote` carries it and this sentence stays silent instead of
 *    printing a third variant of it with a clock time attached.
 *  - a value the sentence would actually state is outside what TimingStep's save guard
 *    accepts (a cleared field arrives as `NaN`). Mid-edit the sentence disappears rather
 *    than claiming "NaN:00", and it never describes a schedule the org could not save.
 *
 * A direct-book org WITH the confirmation digest on gets its own one-clause sentence. That
 * is not a courtesy: the shipped "direct" preset sets `confirmation_digest: true`, so
 * `send-confirmation-digest` mails its artists every day at `confirmation_digest_hour_berlin`
 * (an hour in the workspace zone, despite the key name),
 * and this panel used to be the one place that never said when. The offer window and the
 * offer hour are not validated on that path, because it states neither of them.
 *
 * Deliberately rule-framed ("when a tier opens") rather than clock-framed ("tonight"):
 * an org still in setup has no open tier, so nothing is queued for tonight regardless of
 * the hours, and after the digest hour "tonight" is already past.
 */
export function describeTonight(
  times: FlowTimes,
  flow: TonightFlow | null | undefined,
  t: BookingT,
  // The workspace zone (`useOrgTimeZone()`). Optional only until AvailabilityPage and
  // SendFirstAskStep pass it; a Berlin workspace reads the same either way.
  zone: string = DEFAULT_TIME_ZONE,
): string | null {
  const at = (hour: number) => workspaceTime(hour, zone);
  if (!flow) return null;
  if (flow.active === false) return null;
  if (!flow.artist_acceptance) {
    if (!flow.confirmation_digest) return null;
    if (!isValidDigestHour(times.confirmationDigestHour)) return null;
    return t("timingCopy.tonight.directConfirm", { time: at(times.confirmationDigestHour) });
  }
  if (!isValidWindowHours(times.windowHours)) return null;

  const digest = flow.offer_delivery === "digest";
  // Only validate the hours this sentence will actually state: an immediate-delivery org
  // never mentions the offer hour, so a cleared field there cannot make it wrong.
  if (digest && !isValidDigestHour(times.offerDigestHour)) return null;
  if (flow.confirmation_digest && !isValidDigestHour(times.confirmationDigestHour)) return null;

  // Four full sentences (delivery digest|immediate x confirmation on|off), each pluralised on
  // the window count. Whole sentences, not concatenated fragments, so i18n renders them
  // correctly in either language.
  const count = times.windowHours;
  if (digest) {
    const offerTime = at(times.offerDigestHour);
    return flow.confirmation_digest
      ? t("timingCopy.tonight.digestConfirm", { count, offerTime, time: at(times.confirmationDigestHour) })
      : t("timingCopy.tonight.digestNoConfirm", { count, offerTime });
  }
  return flow.confirmation_digest
    ? t("timingCopy.tonight.immediateConfirm", { count, time: at(times.confirmationDigestHour) })
    : t("timingCopy.tonight.immediateNoConfirm", { count });
}

/**
 * The same sentence for a surface that does NOT print `timingScopeNote` above it.
 *
 * The setup rail prints the schedule in its own footer, where the collapsed timing row
 * would otherwise keep it hidden until someone expands it, and there is no scope note
 * there: a bare "19:00" on that surface is a guess for anyone not in the workspace zone.
 * `describeTonight` already names the zone's city on every clock time, so the note is
 * only added when a time somehow lacks it (see `zoneNoteFor`).
 *
 * A wrapper rather than a flag on `describeTonight`, so the silence rules stay in one
 * place: this speaks exactly when that sentence speaks, and appending a timezone to
 * nothing is not a sentence.
 *
 * The note is chosen from the composed line (`zoneNoteFor`) rather than fixed, because
 * one of the four speaking flows states no clock time at all.
 */
export function describeTonightStandalone(
  times: FlowTimes,
  flow: TonightFlow | null | undefined,
  t: BookingT,
  // The workspace zone. Optional only until AvailabilityPage and SendFirstAskStep pass it.
  zone: string = DEFAULT_TIME_ZONE,
): string | null {
  const line = describeTonight(times, flow, t, zone);
  if (!line) return null;
  const note = zoneNoteFor(line, zone, t);
  return note ? `${line} ${note}` : line;
}
