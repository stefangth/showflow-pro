/**
 * Realtime table → query-key invalidations. Keys are prefix-matched by React Query,
 * so a top-level key (e.g. ['shows']) busts every sub-key under it (['shows','list',id], …).
 * Every listed prefix MUST correspond to a real `useQuery` key somewhere in src — a typo'd
 * or renamed key silently no-ops and breaks cross-client propagation. Exported for testing.
 */
export const REALTIME_INVALIDATIONS: Array<{ table: string; keys: unknown[][] }> = [
  // ['hire-orders'] on bookings + show_dates keeps the hire-order readiness query
  // (['hire-orders','ready',org] — the bookings banner + per-row CTA/chip) fresh
  // when a booking confirm/cancel flips a date's fully_filled status.
  // ['tier-ladder'] keeps the Offers cockpit's per-tier headcounts (useTierLadderCounts)
  // fresh — an offer/booking/response changes who still matches a tier.
  // ['autopilot'] keeps the Today board (useAutopilotToday) live: its "said yes" rows come
  // from bookings + booking_audit_log, its "drafted" rows from hire_orders, and its at-risk
  // cards from show_dates.
  { table: 'bookings',                   keys: [['bookings'], ['hire-orders'], ['tier-ladder'], ['autopilot']] },
  { table: 'show_dates',                 keys: [['show-dates'], ['dashboard-upcoming-dates'], ['artist-eligible-dates'], ['hire-orders'], ['eligibility'], ['autopilot']] },
  { table: 'hire_orders',                keys: [['hire-orders'], ['autopilot']] },
  { table: 'show_date_cast_eligibility', keys: [['show-date-cast-eligibility'], ['eligible-artists'], ['artist-eligible-dates']] },
  { table: 'show_cast_eligibility',      keys: [['cast-eligibility'], ['eligible-artists'], ['artist-eligible-dates'], ['eligibility']] },
  // Booking-setup ladder-coverage query (['eligibility','ladder-coverage',org], the setup
  // rail's Eligibility step) and the Casts & Cities org-wide priority editor both read this table.
  { table: 'cast_city_priority',         keys: [['cast-city-priority'], ['eligibility']] },
  { table: 'cast_members',              keys: [['cast-members'], ['artist-casts'], ['my-cast-memberships'], ['cast-members-counts'], ['cast-roster-counts'], ['eligible-artists'], ['artist-eligible-dates']] }, // cast membership drives both eligibility queries
  // An artist's status decides whether their cast membership counts toward coverage
  // (fetchCastMemberCounts / fetchLadderCoverageInputs filter to status = 'active') and
  // whether a skill they hold counts as held at all (fetchSkillEligibilityGaps applies the
  // same filter), so deactivating an artist has to bust those reads too, not just the
  // artist lists. Without ['skills'], deactivating the sole holder of a required skill
  // leaves another admin's open Get running board reporting the skills step as done.
  { table: 'artists',                    keys: [['artists'], ['my-artist'], ['cast-members-counts'], ['eligibility'], ['skills']] },
  // The join table behind the skill-gap read (['skills','gaps',org], the Get running
  // skills step) and every artist-skill picker. Writing it is exactly how a gap is
  // closed, so it has to reach a board open in another session.
  { table: 'artist_skills',              keys: [['skills'], ['artist-skills']] },
  { table: 'shows',                      keys: [['shows'], ['shows-for-eligibility'], ['shows-program-sub-programs']] },
  { table: 'casts',                      keys: [['casts']] },
  { table: 'cities',                     keys: [['cities']] },
  { table: 'app_settings',               keys: [['app-settings']] },
  { table: 'org_entitlements',           keys: [['entitlements']] },
  { table: 'profiles',                   keys: [['chat-author-profiles']] },
  { table: 'chat_messages',              keys: [['chat-messages']] },
  { table: 'chats',                      keys: [['chat'], ['my-chats']] },
  { table: 'booking_audit_log',          keys: [['admin-audit'], ['autopilot']] },
  // blocked_dates and show_date_required_skills both feed fetchTierLadderCounts'
  // waterfall (blocked exclusion, required-skill match). Both were added to the
  // supabase_realtime publication in 20260812190100, so cross-client refresh for
  // both rows is live.
  { table: 'blocked_dates',              keys: [['blocked-dates'], ['tier-ladder']] },
  { table: 'show_date_required_skills',  keys: [['eligibility'], ['tier-ladder']] },
  // A drop subtracts from the effective required-skill union (fetchRequiredSkillIds),
  // which fetchTierLadderCounts reads — same rationale as show_date_required_skills above.
  { table: 'show_date_skill_drops',      keys: [['eligibility'], ['tier-ladder']] },
  // Run of show sheet, rows and row-artist links (useRunOfShow, useRunOfShowRowCount).
  // The three run_of_show_* tables are deliberately absent: the module is dark by default and
  // its rows change at editing cadence, so they are subscribed page-scoped and feature-gated by
  // useRunOfShowRealtime (src/hooks/useRunOfShowRealtime.ts) instead of globally.
];

/**
 * Collapses bursts of realtime events into one invalidation per query key.
 *
 * Every invalidation cancels the matching in-flight refetch and starts a new one. A demo
 * reset or a bulk import emits hundreds of row events over a few seconds, so invalidating
 * per event can keep a heavy query (the Today board) restarting until the burst ends,
 * showing the old data the whole time. Batching flushes once the stream has been quiet for
 * `quietMs`, and at least every `maxWaitMs` while it keeps going, so each refetch gets
 * time to finish and the screen still updates during a long stream.
 */
export function createInvalidationBatcher(
  invalidate: (key: unknown[]) => void,
  { quietMs = 250, maxWaitMs = 2000 }: { quietMs?: number; maxWaitMs?: number } = {},
) {
  const pending = new Map<string, unknown[]>();
  let quietTimer: ReturnType<typeof setTimeout> | null = null;
  let maxTimer: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    if (quietTimer) clearTimeout(quietTimer);
    if (maxTimer) clearTimeout(maxTimer);
    quietTimer = null;
    maxTimer = null;
  };

  const flush = () => {
    clear();
    const keys = Array.from(pending.values());
    pending.clear();
    keys.forEach(invalidate);
  };

  return {
    push(keys: unknown[][]) {
      keys.forEach((k) => pending.set(JSON.stringify(k), k));
      if (quietTimer) clearTimeout(quietTimer);
      quietTimer = setTimeout(flush, quietMs);
      if (!maxTimer) maxTimer = setTimeout(flush, maxWaitMs);
    },
    dispose() {
      clear();
      pending.clear();
    },
  };
}
