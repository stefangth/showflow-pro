import type { Database } from '@/integrations/supabase/types';

// Table row types
export type Show = Database['public']['Tables']['shows']['Row'];
export type ShowInsert = Database['public']['Tables']['shows']['Insert'];
export type ShowDate = Database['public']['Tables']['show_dates']['Row'];
export type ShowDateInsert = Database['public']['Tables']['show_dates']['Insert'];
export type Artist = Database['public']['Tables']['artists']['Row'];
export type ArtistInsert = Database['public']['Tables']['artists']['Insert'];
export type Booking = Database['public']['Tables']['bookings']['Row'];
export type BookingInsert = Database['public']['Tables']['bookings']['Insert'];
export type BookingAuditLog = Database['public']['Tables']['booking_audit_log']['Row'];
export type Notification = Database['public']['Tables']['notifications']['Row'];
export type Profile = Database['public']['Tables']['profiles']['Row'];
export type AirtableSyncLog = Database['public']['Tables']['airtable_sync_log']['Row'];
export type City = Database['public']['Tables']['cities']['Row'];
export type Cast = Database['public']['Tables']['casts']['Row'];
export type CastMember = Database['public']['Tables']['cast_members']['Row'];
export type ShowCastEligibility = Database['public']['Tables']['show_cast_eligibility']['Row'];
export type ShowDateCastEligibility = Database['public']['Tables']['show_date_cast_eligibility']['Row'];
export type Chat = Database['public']['Tables']['chats']['Row'];
export type ChatMessage = Database['public']['Tables']['chat_messages']['Row'];

// Run of show: the generated rows, with only the jsonb shapes (columns, cells) and the
// CHECK-constrained kind narrowed. The CHECK constraints in
// 20261215132624_run_of_show_schema.sql guarantee these shapes.
export interface RunOfShowColumn {
  key: string;
  label: string;
  width: number;
  visible: boolean;
}
export type RunOfShowRowKind = 'item' | 'section' | 'note';
export type RunOfShowSheet = Omit<Database['public']['Tables']['run_of_show_sheets']['Row'], 'columns'> & {
  columns: RunOfShowColumn[];
  /**
   * Built-in column settings and the display order of all columns (A1,
   * run_of_show_builtin_columns migration). Optional until types.ts is regenerated after that
   * migration is live; always read through normalizeBuiltinColumns / effectiveOrder in
   * src/lib/runOfShow/columns.ts.
   */
  builtin_columns?: unknown;
  column_order?: unknown;
  /**
   * Key of the department column shown to the caller while calling (B1, run_of_show_live
   * migration). Optional until types.ts is regenerated; drop this field at the next types regen.
   */
  live_notes_column?: string | null;
};
export type RunOfShowRow = Omit<Database['public']['Tables']['run_of_show_rows']['Row'], 'cells' | 'kind'> & {
  kind: RunOfShowRowKind;
  cells: Record<string, string>;
  /**
   * False when an item is left out of timing (20261216170000_run_of_show_timed.sql). Optional
   * until types.ts is regenerated after that migration is live; read it as `timed !== false`.
   */
  timed?: boolean;
};
export type RunOfShowRowArtist = Database['public']['Tables']['run_of_show_row_artists']['Row'];

// Enum types
export type ShowStatus = Database['public']['Enums']['show_status'];
export type ArtistStatus = Database['public']['Enums']['artist_status'];
export type AvailabilityStatus = Database['public']['Enums']['availability_status'];
export type BookingStatus = Database['public']['Enums']['booking_status'];
export type ShowDateStatus = Database['public']['Enums']['show_date_status'];
export type AppRole = Database['public']['Enums']['app_role'];

// Extended types for UI
export interface ShowWithDates extends Show {
  show_dates: ShowDate[];
}

export interface BookingWithDetails extends Booking {
  artist: Artist;
  show_date: ShowDate & { show: Show };
}

export interface ShowDateWithBookings extends ShowDate {
  bookings: (Booking & { artist: Artist })[];
  show: Show;
}

/**
 * The show's own program · sub_program identity label. Internal helper for
 * CATALOG surfaces — production lists, the show picker, cast-eligibility headers,
 * Airtable catalog linking — and as a deterministic sort key. These need the raw
 * program/sub_program identity of a *catalog show*, which must not collapse to a
 * single program or custom value (it would lose disambiguation and reorder lists
 * unpredictably). For a *booking / show_date* display, use `referenceLabel`
 * (src/lib/bookingFlow.ts), which honors the org's configured reference field.
 */
export function showIdentityLabel(
  show: { program: string | null; sub_program: string | null } | null | undefined
): string {
  return [show?.program, show?.sub_program].filter(Boolean).join(' · ') || 'Untitled show';
}
