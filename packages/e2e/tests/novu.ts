// Reading the local Novu's e2e organisation through its API, with the
// organisation's secret key, to check what a test's Change made there, and
// choosing a subscriber's preferences there.

import { call, NovuApiError } from "../../inbox/novu/api.ts";
import { e2eNovu } from "../stub/novu.ts";

/** A Notification as Novu's API lists a subscriber's in-app messages. */
export interface Message {
  subject?: string;
  content: string;
  transactionId: string;
  payload?: { data?: Record<string, unknown> };
  data?: Record<string, unknown>;
}

/** One trigger's step (in-app or email), as Novu's activity feed shows it. */
export interface Step {
  /** The trigger's payload's subject: the record's name. */
  subject?: string;
  /** `completed` once it made a message or sent; `canceled` if filtered out. */
  status: string;
  /** What happened to it, step by step. */
  details: string[];
}

/** GETs `path` from the e2e organisation's API, with `search`. */
async function get(path: string, search: Record<string, string>) {
  const { apiUrl, secretKey } = e2eNovu();
  const url = new URL(path, apiUrl);
  for (const [name, value] of Object.entries(search)) {
    url.searchParams.set(name, value);
  }
  const response = await fetch(url, {
    headers: { Authorization: `ApiKey ${secretKey}` },
  });
  if (!response.ok) {
    throw new Error(
      `Novu answered ${response.status}: ${await response.text()}`,
    );
  }
  return ((await response.json()) as { data: unknown[] }).data;
}

/** The in-app messages Novu holds for `email`'s subscriber, newest first. */
export async function notificationsFor(email: string): Promise<Message[]> {
  return (await get("/v1/messages", {
    channel: "in_app",
    subscriberId: email,
    limit: "100",
  })) as Message[];
}

/**
 * The `type` steps of the latest triggers to `email`'s subscriber, newest
 * first, sent or not: Novu's activity feed keeps the triggers a
 * Notification preference filtered out too.
 */
async function stepsFor(
  email: string,
  type: "in_app" | "email",
): Promise<Step[]> {
  const triggers = (await get("/v1/notifications", {
    subscriberIds: email,
  })) as {
    jobs: {
      type: string;
      status: string;
      payload?: { subject?: string };
      executionDetails?: { detail: string }[];
    }[];
  }[];
  return triggers.flatMap(({ jobs }) =>
    jobs
      .filter((job) => job.type === type)
      .map((job) => ({
        subject: job.payload?.subject,
        status: job.status,
        details: (job.executionDetails ?? []).map(({ detail }) => detail),
      })),
  );
}

/**
 * The in-app steps of the latest triggers to `email`'s subscriber, newest
 * first, made into a message or not.
 */
export function inAppStepsFor(email: string): Promise<Step[]> {
  return stepsFor(email, "in_app");
}

/**
 * The email steps of the latest triggers to `email`'s subscriber, newest
 * first, sent or not: `completed` once sent (to Mailpit, `tests/mailpit.ts`),
 * `canceled` when Email is off for the workflow.
 */
export function emailStepsFor(email: string): Promise<Step[]> {
  return stepsFor(email, "email");
}

/** A Channel's on or off, by Channel (`in_app`, `email`). */
export type Channels = Record<string, boolean>;

/** `email`'s subscriber's path in Novu's API. */
const subscriberPath = (email: string) =>
  `/v2/subscribers/${encodeURIComponent(email)}`;

/**
 * Makes `email`'s subscriber, if Novu has none, and chooses `channels` for
 * one workflow, as a User does on Settings' Notifications tab.
 */
export async function choosePreferences(
  email: string,
  workflowId: string,
  channels: Channels,
): Promise<void> {
  const environment = e2eNovu();
  await call(environment, "POST", "/v2/subscribers", {
    subscriberId: email,
    email,
  });
  await call(environment, "PATCH", `${subscriberPath(email)}/preferences`, {
    workflowId,
    channels,
  });
}

/**
 * `email`'s subscriber's Channels for each workflow, by workflowId, or
 * `undefined` when Novu has no subscriber for it.
 */
export async function preferencesOf(
  email: string,
): Promise<Record<string, Channels> | undefined> {
  try {
    const { workflows } = await call<{
      workflows: { channels: Channels; workflow: { identifier: string } }[];
    }>(e2eNovu(), "GET", `${subscriberPath(email)}/preferences`);
    return Object.fromEntries(
      workflows.map(({ channels, workflow }) => [
        workflow.identifier,
        channels,
      ]),
    );
  } catch (error) {
    if (error instanceof NovuApiError && error.status === 404) return undefined;
    throw error;
  }
}
