import { ROUTES } from "@/config/app.config";
import { useAuth } from "@/features/auth/AuthContext";
import { useFeature } from "@/hooks/useEntitlements";

export type RunOfShowBackLink = {
  to: string;
  labelKey: "editor.back" | "editor.backArtist" | "editor.backHome";
};

/**
 * Where the run of show's back link goes. Staff return to the dates list. An artist
 * cannot open that route, so they return to Availability (where their bookings are)
 * when the booking flow is on, and to Today otherwise.
 */
export function useRunOfShowBackLink(): RunOfShowBackLink {
  const { hasRole } = useAuth();
  const bookingFlowOn = useFeature("booking_flow");
  if (hasRole("admin") || hasRole("producer")) {
    return { to: ROUTES.BOOKINGS, labelKey: "editor.back" };
  }
  if (bookingFlowOn) return { to: ROUTES.AVAILABILITY, labelKey: "editor.backArtist" };
  return { to: ROUTES.DASHBOARD, labelKey: "editor.backHome" };
}
