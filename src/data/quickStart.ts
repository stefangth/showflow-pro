import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { OrgKind } from "@/lib/orgKind";
import type { QuickStartInput } from "@/lib/getRunning/quickStart";

/**
 * Quick start data access. Every read filters on `org_id` explicitly (ADR-0003: RLS alone
 * does not narrow rows to the active org). The new casts columns and the two RPCs are not
 * in the generated types, so they go through explicit row interfaces / `as never` casts.
 */

export interface CastAutoRow {
  id: string;
  name: string;
  auto_kind: "everyone" | null;
  auto_sync: boolean;
}

interface ShowRow { id: string; main_cast_slots: number | null }
interface DateRow {
  id: string;
  show_id: string;
  date: string;
  city_id: string | null;
  session_1: string | null;
  status: string;
}
interface PriorityRow {
  city_id: string;
  cast: { cast_members: { artist: { status: string } | null }[] } | null;
}

export async function fetchQuickStartInput(
  client: SupabaseClient<Database>,
  args: { orgId: string; kind: OrgKind; today: string },
): Promise<QuickStartInput> {
  const { orgId, kind, today } = args;
  const [shows, dates, artists, priority, bookings, audit] = await Promise.all([
    client.from("shows").select("id, main_cast_slots").eq("org_id", orgId).eq("status", "active"),
    client
      .from("show_dates")
      .select("id, show_id, date, city_id, session_1, status")
      .eq("org_id", orgId)
      .gte("date", today),
    client.from("artists").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "active"),
    client
      .from("cast_city_priority")
      // Only "is this cast staffed?" matters, so fetch at most one active member per cast
      // instead of every member of every first-ranked cast (Everyone can hold the whole roster).
      .select("city_id, cast:casts(cast_members(artist:artists!inner(status)))")
      .eq("org_id", orgId)
      .eq("priority", 1)
      .eq("cast.cast_members.artist.status", "active")
      .limit(1, { referencedTable: "cast.cast_members" }),
    client.from("bookings").select("id").eq("org_id", orgId).limit(1),
    client.from("booking_audit_log").select("id").eq("org_id", orgId).limit(1),
  ]);
  for (const r of [shows, dates, artists, priority, bookings, audit]) {
    if (r.error) throw r.error;
  }

  const showRows = (shows.data ?? []) as unknown as ShowRow[];
  const dateRows = (dates.data ?? []) as unknown as DateRow[];
  const priorityRows = (priority.data ?? []) as unknown as PriorityRow[];

  const staffed = new Set<string>();
  for (const p of priorityRows) {
    if (p.cast?.cast_members.some((m) => m.artist?.status === "active")) staffed.add(p.city_id);
  }

  return {
    kind,
    activeShowIds: showRows.map((s) => s.id),
    dates: dateRows.map((d) => ({
      id: d.id,
      showId: d.show_id,
      date: d.date,
      cityId: d.city_id,
      session1: d.session_1,
      status: d.status,
    })),
    showMainSlots: Object.fromEntries(showRows.map((s) => [s.id, s.main_cast_slots])),
    activeArtistCount: artists.count ?? 0,
    tier1StaffedCityIds: [...staffed],
    anyAskSent: (bookings.data ?? []).length > 0 || (audit.data ?? []).length > 0,
  };
}

export async function fetchCastAutoFlags(
  client: SupabaseClient<Database>,
  args: { orgId: string },
): Promise<CastAutoRow[]> {
  const { data, error } = await client.from("casts").select("id, name, auto_kind, auto_sync").eq("org_id", args.orgId);
  if (error) throw error;
  return (data ?? []) as unknown as CastAutoRow[];
}

interface CityFirstCastRow {
  cast_id: string;
  cast: { id: string; name: string } | null;
  city: { name: string } | null;
}

export interface CityFirstCast {
  castId: string;
  castName: string;
  cityName: string;
}

/** The casts ranked priority 1 in one city (org default ladder, the one `create_main_cast`
 *  fills). The Main cast step reads it to tell an unstaffed first cast apart from none. */
export async function fetchCityFirstCasts(
  client: SupabaseClient<Database>,
  args: { orgId: string; cityId: string },
): Promise<CityFirstCast[]> {
  const { data, error } = await client
    .from("cast_city_priority")
    .select("cast_id, cast:casts(id, name), city:cities(name)")
    .eq("org_id", args.orgId)
    .eq("city_id", args.cityId)
    .eq("priority", 1);
  if (error) throw error;
  return ((data ?? []) as unknown as CityFirstCastRow[]).map((r) => ({
    castId: r.cast_id,
    castName: r.cast?.name ?? "",
    cityName: r.city?.name ?? "",
  }));
}

export async function createMainCast(
  client: SupabaseClient<Database>,
  args: { orgId: string; name: string; artistIds: string[] },
): Promise<string> {
  const { data, error } = await client.rpc(
    "create_main_cast" as never,
    { p_org: args.orgId, p_name: args.name, p_artist_ids: args.artistIds } as never,
  );
  if (error) throw error;
  return data as unknown as string;
}

export async function setEveryoneManual(client: SupabaseClient<Database>, args: { orgId: string }): Promise<void> {
  const { error } = await client.rpc("set_everyone_manual" as never, { p_org: args.orgId } as never);
  if (error) throw error;
}
