// Reading the local Novu's e2e organisation through its API, with the
// organisation's secret key, to check what a test's Change made there.

import { e2eNovu } from "../stub/novu.ts";

/** A Notification as Novu's API lists a subscriber's in-app messages. */
export interface Message {
  subject?: string;
  content: string;
  transactionId: string;
  payload?: { data?: Record<string, unknown> };
  data?: Record<string, unknown>;
}

/** One trigger's in-app step, as Novu's activity feed shows it. */
export interface InAppStep {
  /** The trigger's payload's subject: the record's name. */
  subject?: string;
  /** `completed` once it made a message; `canceled` if it was filtered out. */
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
 * The in-app steps of the latest triggers to `email`'s subscriber, newest
 * first, made into a message or not: Novu's activity feed keeps the
 * triggers a Notification preference filtered out too.
 */
export async function inAppStepsFor(email: string): Promise<InAppStep[]> {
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
      .filter(({ type }) => type === "in_app")
      .map((job) => ({
        subject: job.payload?.subject,
        status: job.status,
        details: (job.executionDetails ?? []).map(({ detail }) => detail),
      })),
  );
}
