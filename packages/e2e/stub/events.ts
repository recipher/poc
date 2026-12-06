// The stub's EventBridge: it answers the Apps' `PutEvents` on the `Bus`, then
// hands each Event to the subscribers of its `source`, as the stage's rules
// do. Each receiving App's real subscriber handler runs in a process of its
// own (`subscriber.ts`), forked on its first Event and kept, as a Lambda
// container is. Nothing retries: a failure is logged, and the Event dropped.

import { type ChildProcess, fork } from "node:child_process";
import { randomUUID } from "node:crypto";

import { nudgeLinks } from "./config.ts";
import { databaseLink } from "./databases.ts";
import { forward } from "./nudges.ts";

/** The Apps that receive Events, each with its subscriber. */
const receivers = ["worker", "account", "home"] as const;
type Receiver = (typeof receivers)[number];

export function isReceiver(app: unknown): app is Receiver {
  return receivers.includes(app as Receiver);
}

/**
 * The receivers whose subscribers nudge their pages, so are linked to the
 * stub's Realtime, as `infra/` links them. Account's doesn't nudge.
 */
const nudging: readonly Receiver[] = ["worker", "home"];

/**
 * Who receives each `source`, as `infra/` subscribes them: Worker takes
 * Account's Events, Account takes Worker's, and Home takes both.
 */
const subscriptions: Record<string, Receiver[]> = {
  "poc.account": ["worker", "home"],
  "poc.worker": ["account", "home"],
};

/** What the stub sends a subscriber's process: one EventBridge event. */
export interface Delivery {
  envelope: {
    version: "0";
    id: string;
    "detail-type": string;
    source: string;
    account: string;
    time: string;
    region: string;
    resources: string[];
    detail: unknown;
  };
}

/** A `PutEvents` entry, as the Apps' EventBridge publisher sends it. */
interface Entry {
  Source?: string;
  DetailType?: string;
  Detail?: string;
}

const processes = new Map<Receiver, ChildProcess>();

/** `app`'s subscriber process, forked on first use. */
function subscriber(app: Receiver) {
  let child = processes.get(app);
  if (!child) {
    child = fork(new URL("./subscriber.ts", import.meta.url), [app], {
      env: {
        ...process.env,
        ...databaseLink(app),
        // Its link to the stub's Realtime, for its Nudges.
        ...(nudging.includes(app) ? nudgeLinks.publisher : {}),
      },
    });
    child.on("exit", () => processes.delete(app));
    processes.set(app, child);
  }
  return child;
}

/** Hands an accepted entry, as an EventBridge event, to its subscribers. */
function deliver(entry: Entry, id: string) {
  const envelope: Delivery["envelope"] = {
    version: "0",
    id,
    "detail-type": entry.DetailType ?? "",
    source: entry.Source ?? "",
    account: "000000000000",
    time: new Date().toISOString(),
    region: "eu-west-2",
    resources: [],
    detail: JSON.parse(entry.Detail ?? "{}"),
  };
  for (const app of subscriptions[envelope.source] ?? []) {
    subscriber(app).send({ envelope } satisfies Delivery);
  }
  // As `NudgeForwarder`, beside the subscribers.
  forward(envelope).catch((error) =>
    console.error(`Couldn't forward Event ${id} as a Nudge, dropped:`, error),
  );
}

/**
 * Answers EventBridge's `PutEvents`, as JSON over HTTP, accepting every
 * entry. `deliver` hands the Events on, once the answer has gone.
 */
export function putEvents(body: string) {
  const { Entries = [] } = JSON.parse(body || "{}") as { Entries?: Entry[] };
  const ids = Entries.map(() => randomUUID());
  return {
    status: 200,
    body: { FailedEntryCount: 0, Entries: ids.map((EventId) => ({ EventId })) },
    deliver() {
      Entries.forEach((entry, index) => {
        try {
          deliver(entry, ids[index]);
        } catch (error) {
          console.error(
            `Couldn't deliver Event ${ids[index]}, dropped:`,
            error,
          );
        }
      });
    },
  };
}
