// Triggering one of the Inbox's Novu workflows for one recipient, as
// `InboxSubscriber` does for every Notification and security email, and
// Settings for the Email change's link (`@poc/inbox/novu/trigger`).

import { call, type NovuEnvironment } from "./api.ts";

export interface Trigger {
  workflow: string;
  to: string;
  /** Novu dedupe key: repeats with the same id are ignored. */
  transactionId: string;
  payload: Record<string, unknown>;
}

interface TriggerResult {
  acknowledged: boolean;
  status: string;
}

/**
 * Triggers a workflow for one recipient: to their subscriber, by lowercased
 * email, given as its email too, since Novu has no profile for it and an
 * email step needs an address (ADRs 0021, 0032). Throws on any refusal,
 * and on a 201 that Novu didn't process (an inactive or missing workflow),
 * so a misconfigured stage fills `InboxFailedEvents` rather than dropping.
 */
export async function trigger(
  environment: NovuEnvironment,
  { workflow, to, transactionId, payload }: Trigger,
): Promise<void> {
  const result = await call<TriggerResult>(
    environment,
    "POST",
    "/v1/events/trigger",
    {
      name: workflow,
      to: { subscriberId: to, email: to },
      transactionId,
      payload,
    },
  );
  if (result.status !== "processed") {
    throw new Error(
      `Novu didn't process ${workflow} for ${to}: ${result.status}`,
    );
  }
}
