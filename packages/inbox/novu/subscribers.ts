// Forgetting Novu subscribers, for e2e's global setup: each run starts with
// none of its Users' Notifications (ADR 0022).

import { call, NovuApiError, type NovuEnvironment } from "./api.ts";

/**
 * Deletes each User's subscriber, by email trimmed and lowercased as
 * `InboxSubscriber` triggers with (ADR 0021), and with it their
 * Notifications. One Novu doesn't have is passed over.
 */
export async function deleteSubscribers(
  environment: NovuEnvironment,
  emails: string[],
): Promise<void> {
  for (const email of emails) {
    const id = encodeURIComponent(email.trim().toLowerCase());
    try {
      await call(environment, "DELETE", `/v2/subscribers/${id}`);
    } catch (error) {
      if (!(error instanceof NovuApiError && error.status === 404)) throw error;
    }
  }
}
