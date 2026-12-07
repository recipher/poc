import { notificationsSettings } from "@poc/notifications/server";
import { Resource } from "sst";

/**
 * What opens the Notifications of the effective User with `email` in the
 * browser (ADRs 0020, 0021): their subscriber id, its HMAC and Novu's public
 * settings, never the secret key. None without an email, or on a stage
 * without the `Novu` link, where the Inbox is inert.
 */
export function notificationsFor(email: string | undefined) {
  return notificationsSettings(
    email,
    "Novu" in Resource ? Resource.Novu : undefined,
  );
}
