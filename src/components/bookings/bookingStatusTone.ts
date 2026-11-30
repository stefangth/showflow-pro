import type { Tone } from "@/components/ui/tones";

/**
 * Status to TONES tone for show dates and bookings, for surfaces that render a
 * StatusPill instead of the Badge-variant helpers (the public sandbox page).
 * Labels come from elsewhere: date statuses from the `bookings` namespace
 * (`status.*`, same as Shows & Bookings), booking statuses from
 * `bookingStatusDisplayLabel` in `src/lib/bookings.ts`. Unknown statuses fall
 * back to "neutral" at the call site. Hire orders have their own map in
 * `src/components/hireOrders/hireOrderStatusTone.ts`.
 */
export const SHOW_DATE_STATUS_TONE: Record<string, Tone> = {
  fully_filled: "confirmed",
  partially_filled: "waiting",
  open: "neutral",
  cancelled: "neutral",
};

export const BOOKING_STATUS_TONE: Record<string, Tone> = {
  confirmed: "confirmed",
  soft_booked: "waiting",
  suggested: "accent",
  cancelled: "neutral",
};
