import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export interface MyProfile {
  user_id: string;
  display_name: string | null;
  phone: string | null;
  /** Chosen IANA zone; null means Automatic (follow the device). */
  time_zone: string | null;
  /** Zone the device last reported at sign-in. */
  detected_time_zone: string | null;
  /** Chosen date order (dmy, mdy, ymd); null means the workspace format. */
  date_order: string | null;
  /** Chosen clock (h23, h12); null means the workspace format. */
  clock: string | null;
}

/** The editable profile fields. */
export interface MyProfilePatch {
  display_name?: string | null;
  phone?: string | null;
  time_zone?: string | null;
  date_order?: string | null;
  clock?: string | null;
}

/** The signed-in user's global profile row (or null). */
export async function fetchMyProfile(
  client: SupabaseClient<Database>,
  userId: string,
): Promise<MyProfile | null> {
  const { data, error } = await client
    .from("profiles")
    .select("user_id, display_name, phone, time_zone, detected_time_zone, date_order, clock")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as MyProfile | null) ?? null;
}

/** Update the editable profile fields for the signed-in user. */
export async function updateMyProfile(
  client: SupabaseClient<Database>,
  userId: string,
  patch: MyProfilePatch,
): Promise<void> {
  const { error } = await client.from("profiles").update(patch).eq("user_id", userId);
  if (error) throw error;
}

/** Record the zone this device reports, so emails and other server-side times can
 *  use it for a person on Automatic. Only writes when it changed. */
export async function recordDetectedTimeZone(
  client: SupabaseClient<Database>,
  userId: string,
  zone: string,
): Promise<void> {
  const { error } = await client
    .from("profiles")
    .update({ detected_time_zone: zone })
    .eq("user_id", userId)
    .or(`detected_time_zone.is.null,detected_time_zone.neq.${zone}`);
  if (error) throw error;
}

export async function fetchMyHasPassword(client: SupabaseClient<Database>): Promise<boolean> {
  const { data, error } = await client.rpc("my_has_password");
  if (error) throw error;
  return data;
}

export async function setMyPassword(client: SupabaseClient<Database>, password: string): Promise<void> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
}

export async function requestPasswordReauthentication(client: SupabaseClient<Database>): Promise<void> {
  const { error } = await client.auth.reauthenticate();
  if (error) throw error;
}

export async function changeMyPassword(
  client: SupabaseClient<Database>,
  args: { password: string; currentPassword?: string; nonce?: string },
): Promise<void> {
  const attributes = {
    password: args.password,
    ...(args.currentPassword !== undefined ? { current_password: args.currentPassword } : {}),
    ...(args.nonce !== undefined ? { nonce: args.nonce } : {}),
  };
  const { error } = await client.auth.updateUser(attributes);
  if (error) throw error;
}

/** Send a password-recovery email (Supabase built-in), returning the user to `redirectTo`. */
export async function requestPasswordReset(
  client: SupabaseClient<Database>,
  email: string,
  redirectTo: string,
): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

/** Set a new password for the user in the current (recovery/invite) session. */
export async function setNewPassword(client: SupabaseClient<Database>, newPassword: string): Promise<void> {
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
}
