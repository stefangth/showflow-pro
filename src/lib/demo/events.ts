/** Window events the run-of-show rail fires so a cue's effect shows up where the
 *  prospect is looking. Each listener re-checks that the active org is a demo org,
 *  so a stray dispatch can never pop chrome open on a real customer org. */

/** `drop_notifications` landed rows: open the notification bell. */
export const DEMO_OPEN_NOTIFICATIONS_EVENT = "demo:open-notifications";

/** "Show the email" on the issue toast: open the newest captured send's preview. */
export const DEMO_SHOW_LATEST_SEND_EVENT = "demo:show-latest-send";
