/**
 * What the browser needs to open a User's Notifications: their subscriber
 * id (lowercased email, ADR 0021), its HMAC, and Novu's public settings.
 * Never the secret key.
 */
export type NotificationsSettings = {
  subscriberId: string;
  subscriberHash: string;
  applicationIdentifier: string;
  apiUrl: string;
  socketUrl: string;
};

/** The `Novu` link's properties (infra/novu.ts). */
export type NovuLink = {
  secretKey: string;
  applicationIdentifier: string;
  apiUrl: string;
  socketUrl: string;
};
