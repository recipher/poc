// Triggering one of the Inbox's Novu workflows for one recipient, as
// `InboxSubscriber` does for every Notification and security email, and
// Settings for the Email change's link (`@poc/inbox/novu/trigger`).

import { call, type NovuEnvironment } from "./api.ts";

/** One trigger of a workflow, for one recipient. */
export interface Trigger {
  workflow: string;
  /** The recipient's email, as a key (ADR 0021). */
  to: string;
  /** Novu's dedupe key: a repeat with the same one is ignored. */
  transactionId: string;
  /** What the workflow's steps show, as they name it. */
  payload: Record<string, unknown>;
}

/** What Novu answers a trigger with. */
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
