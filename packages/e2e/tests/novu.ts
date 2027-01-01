// Reading the local Novu's e2e organisation through its API, with the
// organisation's secret key, to check what a test's Change made there,
// choosing a subscriber's preferences there, and making a Notification under
// `record-changed`, the workflow before the split (ADR 0032).

import { randomUUID } from "node:crypto";

import { call, NovuApiError } from "../../inbox/novu/api.ts";
import { deleteWorkflow } from "../../inbox/novu/setup.ts";
import { trigger } from "../../inbox/novu/trigger.ts";
import { e2eNovu } from "../stub/novu.ts";

export interface Message {
  subject?: string;
  content: string;
  transactionId: string;
  payload?: { data?: Record<string, unknown> };
  data?: Record<string, unknown>;
}

export interface Step {
  subject?: string;
  /** `completed` once it made a message or sent; `canceled` if filtered out. */
  status: string;
  details: string[];
}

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

/**
 * `email`'s in-app Notifications. Throws while Novu has no subscriber for
 * it, which its first trigger makes, so ask inside `toPass`.
 *
 * It asks for the subscriber at `/v2/subscribers` first, which Novu doesn't
 * cache. `/v1/messages` caches its lookup for about two hours, a missing
 * subscriber too, and Novu clears that just before it makes one: asked in
 * between, it would answer 404 for the rest of the run.
 */
export async function notificationsFor(email: string): Promise<Message[]> {
  await call(e2eNovu(), "GET", subscriberPath(email));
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

export type Channels = Record<string, boolean>;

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

/**
 * `record-changed` as it was before the split into a workflow per App
 * (ADR 0032), which `setUpNovu` now deletes: its in-app step mapping
 * `payload.data`'s scalars for the browser.
 */
const recordChanged = {
  workflowId: "record-changed",
  name: "Record changed",
  active: true,
  validatePayload: false,
  preferences: { user: null },
  steps: [
    {
      stepId: "in-app",
      name: "In-app",
      type: "in_app",
      controlValues: {
        subject: "{{payload.subject}}",
        body: "{{payload.body}}",
        data: {
          app: "{{payload.data.app}}",
          path: "{{payload.data.path}}",
          kind: "{{payload.data.kind}}",
          recordId: "{{payload.data.recordId}}",
        },
        disableOutputSanitization: true,
      },
    },
  ],
};

/**
 * Makes `record-changed` again in the e2e organisation, as a stage had it
 * before the split, so a test can make a Notification under it.
 */
export async function makeRecordChanged(): Promise<void> {
  try {
    await call(e2eNovu(), "POST", "/v2/workflows", recordChanged);
  } catch (error) {
    // Left by a run that stopped before deleting it.
    if (!(error instanceof NovuApiError && error.status === 409)) throw error;
  }
}

export type RecordChangedPayload = {
  subject: string;
  body: string;
  data: { app: string; path: string; kind: string; recordId: string };
};

export async function triggerRecordChanged(
  email: string,
  payload: RecordChangedPayload,
): Promise<void> {
  await trigger(e2eNovu(), {
    workflow: "record-changed",
    to: email,
    transactionId: randomUUID(),
    payload,
  });
}

export function deleteRecordChanged(): Promise<void> {
  return deleteWorkflow(e2eNovu(), "record-changed");
}
