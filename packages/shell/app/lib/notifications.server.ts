import { notificationsSettings } from "@poc/notifications/server";
import { Resource } from "sst";

/**
 * What opens the bell's Notifications in the browser for the effective User
 * with `email` (ADR 0021): their subscriber id, its HMAC and Novu's public
 * settings, never the secret key. None without an email, or on a stage
 * without the `Novu` link, so the bell is inert.
 */
export function notificationsFor(email: string | undefined) {
  return notificationsSettings(
    email,
    "Novu" in Resource ? Resource.Novu : undefined,
  );
}
