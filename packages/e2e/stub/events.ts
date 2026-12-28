// The stub's EventBridge: it answers the Apps' `PutEvents` on the `Bus`, then
// hands each Event to the subscribers of its `source`, as the stage's rules
// do. Each receiving App's real subscriber handler runs in a process of its
// own (`subscriber.ts`), forked on its first Event and kept, as a Lambda
// container is. Nothing retries: a failure is logged, and the Event dropped.

import { type ChildProcess, fork } from "node:child_process";
import { randomUUID } from "node:crypto";

import {
  accountSource,
  entitiesSource,
  filesSource,
  holidaysDetailTypes,
  holidaysSource,
  operationsTeamDetailTypes,
  overseasBasisReviewDueDetailType,
  owningAppDetailTypes,
  payrollProviderDetailTypes,
  payrollProviderMembershipsEndingDetailType,
  settingsSource,
  shellSource,
  trackSource,
  workerSource,
} from "@poc/events";

import {
  busLinks,
  certificateFile,
  emailChangeFlag,
  nudgeLinks,
  settingsManagementClient,
  stubHost,
  urls,
} from "./config.ts";
import { databaseLink } from "./databases.ts";
import { fgaLink, fgaWriterLink } from "./fga.ts";
import type { Receiver } from "./handlers.ts";
import { novuLink } from "./novu.ts";
import { forward } from "./nudges.ts";

/**
 * Who receives each `source`, as `infra/` subscribes them: Worker takes
 * Account's Events, Account takes Worker's, Home and the Inbox take both,
 * the Inbox alone takes Holidays' `Sync finished` and Account its
 * Country-year snapshots (ADR 0063), Worker, Account and
 * the Inbox take Settings' (`Email changed`), Service alone takes the
 * Shell's (ADR 0037), Account and Home take Entities' (ADR 0044), and the
 * Inbox those that tell someone (ADR 0116), and Home
 * alone Track's (ADR 0108), and the Inbox alone Files' (ADR 0116). Access
 * takes Settings' too, to move an Administrator (ADR 0034), but not
 * Worker's, Account's and Entities' here: on a stage it makes their Owners
 * and members Users, which the stub's fake Management API doesn't keep. Settings
 * takes Worker's and Account's `Email change requested` alone ({@link
 * detailTypesOf}).
 */
const subscriptions: Record<string, Receiver[]> = {
  [accountSource]: ["worker", "home", "inbox", "settings"],
  [workerSource]: ["account", "home", "inbox", "settings"],
  [holidaysSource]: ["account", "inbox"],
  [settingsSource]: ["worker", "account", "inbox", "access"],
  [shellSource]: ["service"],
  [entitiesSource]: ["account", "home", "inbox"],
  [trackSource]: ["home"],
  [filesSource]: ["inbox"],
};

/**
 * The only `detail-type`s a receiver's rule takes from a `source`, for one
 * whose rule names some, as `infra/settings.ts`', `infra/inbox.ts`' and
 * `infra/account.ts`' do.
 */
const detailTypesOf: Partial<
  Record<Receiver, Partial<Record<string, string[]>>>
> = {
  settings: {
    [workerSource]: [owningAppDetailTypes.emailChangeRequested],
    [accountSource]: [owningAppDetailTypes.emailChangeRequested],
  },
  inbox: {
    [holidaysSource]: [holidaysDetailTypes.syncFinished],
    [entitiesSource]: [
      operationsTeamDetailTypes.changed,
      payrollProviderDetailTypes.changed,
      payrollProviderMembershipsEndingDetailType,
      overseasBasisReviewDueDetailType,
    ],
  },
  account: {
    [holidaysSource]: [
      holidaysDetailTypes.holidaysChanged,
      holidaysDetailTypes.holidaysAnnounced,
    ],
  },
};

/**
 * A receiver's links, as `infra/` links its subscriber: an App with a
 * database gets its `<App>Database`, to its e2e database, and the stub's
 * Realtime, to nudge its pages; Worker and Account get the stub's Bus too,
 * to publish what they write on `Email changed`, and the e2e FGA
 * store's links, to write their tuples; the Inbox gets the `Novu`
 * link to the local Novu's e2e organisation, read when its first Event
 * comes, after global setup has written the keys, and the suite's Shell
 * URL, which its emails link into, and `InboxFga`, to the e2e FGA store, as `infra/inbox.ts` gives it; Service
 * gets only its `ServiceDatabase`, as it nudges nothing and publishes
 * nothing; Access gets only `Fga` and `FgaWriter`, to the local OpenFGA's
 * e2e store. Settings gets its `SettingsDatabase`, its `SettingsManagement`
 * at the stub's fake Management API (trusting the stub's certificate), the
 * `Novu` link, the stub's Bus, to publish the `Email change refused` it
 * writes, with a region and dummy credentials, the Shell's URL, and the
 * flag that turns the Email change on for the stub's throwaway Users, as
 * Worker's and Account's servers get it, so it starts what they ask for.
 */
function links(app: Receiver): Record<string, string> {
  if (app === "access") return { ...fgaLink(), ...fgaWriterLink() };
  if (app === "settings") {
    return {
      ...databaseLink(app),
      SST_RESOURCE_SettingsManagement: JSON.stringify({
        domain: stubHost,
        ...settingsManagementClient,
        type: "sst.sst.Linkable",
      }),
      ...novuLink(),
      ...busLinks,
      AWS_REGION: "eu-west-2",
      AWS_ACCESS_KEY_ID: "e2e",
      AWS_SECRET_ACCESS_KEY: "e2e",
      NODE_EXTRA_CA_CERTS: certificateFile,
      SHELL_URL: urls.shell,
      ...emailChangeFlag(),
    };
  }
  if (app === "inbox") {
    return {
      ...novuLink(),
      ...fgaLink("InboxFga"),
      SHELL_URL: urls.shell,
    };
  }
  if (app === "service") return databaseLink(app);
  return {
    ...databaseLink(app),
    ...nudgeLinks.publisher,
    ...(app === "home" ? {} : busLinks),
    ...(app === "worker" || app === "account"
      ? { ...fgaLink(), ...fgaWriterLink() }
      : {}),
  };
}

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
      env: { ...process.env, ...links(app) },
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
    const detailTypes = detailTypesOf[app]?.[envelope.source];
    if (detailTypes && !detailTypes.includes(envelope["detail-type"])) continue;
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
