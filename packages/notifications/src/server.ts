import { createHmac } from "node:crypto";

import { Resource } from "sst";

import type { NotificationsSettings, NovuLink } from "./settings";

export type { NotificationsSettings, NovuLink };

/**
 * Novu's subscriber id for a User: their email, trimmed and lowercased
 * (ADR 0021), as `InboxSubscriber` triggers to.
 */
export function subscriberId(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * The HMAC (SHA-256, hex) of the User's subscriber id with the Novu
 * environment's secret key, which opens their Inbox session in the browser
 * (ADR 0020).
 */
export function subscriberHash(email: string, secretKey: string): string {
  return createHmac("sha256", secretKey)
    .update(subscriberId(email))
    .digest("hex");
}

/**
 * What to hand the browser for the User with `email`, given the `Novu` link:
 * nothing without an email or without the link, so the bell stays inert.
 */
export function notificationsSettings(
  email: string | undefined,
  novu: NovuLink | undefined,
): NotificationsSettings | undefined {
  if (!email?.trim() || !novu) return undefined;
  return {
    subscriberId: subscriberId(email),
    subscriberHash: subscriberHash(email, novu.secretKey),
    applicationIdentifier: novu.applicationIdentifier,
    apiUrl: novu.apiUrl,
    socketUrl: novu.socketUrl,
  };
}

/**
 * What to hand the browser for the effective User with `email`, from this
 * server's `Novu` link: `notificationsSettings` with the link read only if
 * it's there, as a stage without Novu (and a unit test) has none, and
 * reading a missing link from `Resource` throws.
 */
export function notificationsSettingsFor(
  email: string | undefined,
): NotificationsSettings | undefined {
  return notificationsSettings(
    email,
    "Novu" in Resource ? (Resource.Novu as NovuLink) : undefined,
  );
}
