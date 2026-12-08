/**
 * What the Inbox does when a User's email changes (ADR 0031): Novu knows a
 * User by their email (ADR 0021) and can't rename a subscriber, so the
 * Inbox makes the subscriber for the new email and gives it the old one's
 * Notification preferences (ADR 0032). The old subscriber, and the
 * Notifications it holds, stay where they are.
 */

import type { EmailChangedDetail } from "@poc/events";

import { call, NovuApiError, type NovuEnvironment } from "../novu/api.ts";
import { emailChanged } from "../novu/setup.ts";
import type { Trigger } from "../novu/trigger.ts";

/** A subscriber's path in Novu's API, by its id, the email. */
const subscriberPath = (email: string) =>
  `/v2/subscribers/${encodeURIComponent(email)}`;

/** When an Email change was confirmed, as its email says: in UTC. */
const whenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

/**
 * The trigger telling the old email that it changed (ADR 0031):
 * `email-changed`, critical, so sent whatever the User chose, with the old
 * and new emails and when. Its `transactionId` is the Email change's id,
 * so a repeat of the Event is sent once.
 */
export function emailChangedTrigger({
  id,
  from,
  to,
  at,
}: EmailChangedDetail): Trigger {
  return {
    workflow: emailChanged,
    to: from,
    transactionId: id,
    payload: { from, to, when: whenFormat.format(new Date(at)) },
  };
}

/** A Channel's on or off, by Channel, as Novu's preferences give them. */
type Channels = Record<string, boolean>;

/**
 * A subscriber's Notification preferences, as Novu's API gives them: the
 * global Channels and each workflow's. Critical workflows aren't listed.
 */
interface Preferences {
  global: { channels: Channels };
  workflows: { channels: Channels; workflow: { identifier: string } }[];
}

/**
 * The old email's Notification preferences, or `undefined` when Novu has
 * no subscriber for it: nobody ever told them anything, so they never
 * chose.
 */
async function preferencesOf(
  environment: NovuEnvironment,
  email: string,
): Promise<Preferences | undefined> {
  try {
    return await call<Preferences>(
      environment,
      "GET",
      `${subscriberPath(email)}/preferences`,
    );
  } catch (error) {
    if (error instanceof NovuApiError && error.status === 404) return undefined;
    throw error;
  }
}

/**
 * Makes the new email's subscriber, given as its email too, then gives it
 * the old one's Notification preferences: the global ones first, since
 * Novu applies them to every workflow, then each workflow's, replacing
 * whatever the new one had. Of the global Channels only those off are
 * copied: Novu shows one nobody chose as on, and one chosen on overrides
 * every workflow's default, a workflow added later's too, so copying it
 * would turn on Email for that workflow by default. Each step can be repeated: Novu's create is an
 * upsert, and the preferences are set, not toggled, so a retry is
 * harmless. Any refusal throws, so Lambda retries the Event.
 */
export async function moveSubscriber(
  environment: NovuEnvironment,
  { from, to }: EmailChangedDetail,
): Promise<void> {
  await call(environment, "POST", "/v2/subscribers", {
    subscriberId: to,
    email: to,
  });
  const preferences = await preferencesOf(environment, from);
  if (!preferences) return;
  const path = `${subscriberPath(to)}/preferences`;
  const globalOff = Object.fromEntries(
    Object.entries(preferences.global.channels).filter(([, on]) => !on),
  );
  if (Object.keys(globalOff).length > 0) {
    await call(environment, "PATCH", path, { channels: globalOff });
  }
  for (const { channels, workflow } of preferences.workflows) {
    await call(environment, "PATCH", path, {
      channels,
      workflowId: workflow.identifier,
    });
  }
}
