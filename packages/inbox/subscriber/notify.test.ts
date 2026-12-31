// @vitest-environment node
import {
  maintenanceReader,
  type MaintenanceSwitch,
  writerPaused,
} from "@poc/auth/maintenance";
import type { RequestApproval } from "@poc/events";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setUpNovu } from "../novu/setup.ts";
import { fakeNovu } from "../testing/novu.ts";
import { notificationsHandler } from "./notify.ts";

const novu = { apiUrl: "http://novu.test", secretKey: "sk_test" };

const jane = {
  id: "auth0|jane",
  name: "Jane Smith",
  email: "jane@example.com",
};
const system = { id: "system", name: "System", email: "" };

type Kind = "added" | "changed" | "archived" | "restored" | "announced";
type Author = typeof jane;

/**
 * What SQS hands `InboxSubscriber`: a batch of one record, carrying what
 * EventBridge put on its queue around an Event's detail.
 */
function envelope<Detail>(detailType: string, source: string, detail: Detail) {
  const event = {
    version: "0",
    id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
    "detail-type": detailType,
    source,
    account: "123456789012",
    time: "2026-12-05T10:00:01Z",
    region: "eu-west-2",
    resources: [],
    detail,
  };
  return {
    Records: [
      {
        messageId: "message-1",
        body: JSON.stringify(event),
      },
    ],
  };
}

/** The handler's answer when the batch's Event succeeded. */
const acknowledged = { batchItemFailures: [] };

/**
 * Throws what the handler failed on, once it has reported the batch's one
 * Event as failed, for SQS to retry.
 */
async function failed(
  response: Promise<{ batchItemFailures: { itemIdentifier: string }[] }>,
) {
  expect((await response).batchItemFailures).toEqual([
    { itemIdentifier: "message-1" },
  ]);
  throw vi.mocked(console.error).mock.calls.at(-1)?.[1];
}

const accountEventId = "01KH0000000000000000000EA1";
const accountId = "01KH00000000000000000000A1";

/** An Account Event, by `by` unless said otherwise. */
function accountEvent(
  kind: Kind,
  {
    by = jane,
    before,
    account = {},
  }: {
    by?: Author;
    before?: Record<string, unknown>;
    account?: Record<string, unknown>;
  } = {},
) {
  return envelope(`Account ${kind}`, "poc.account", {
    id: accountEventId,
    by,
    account: {
      id: accountId,
      name: "Acme Ltd",
      ownerEmail: "owner@example.com",
      country: "GB",
      plan: "Pro",
      status: "Active",
      customerSince: "2025-01-01",
      seats: 12,
      archived: kind === "archived",
      version: 2,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
      ...account,
    },
    ...(before ? { before } : {}),
  });
}

const workerEventId = "01KH0000000000000000000EW1";
const workerId = "01KH00000000000000000000W1";

/** A Worker Event, by `by` unless said otherwise. */
function workerEvent(
  kind: Kind,
  {
    by = jane,
    before,
    worker = {},
  }: {
    by?: Author;
    before?: Record<string, unknown>;
    worker?: Record<string, unknown>;
  } = {},
) {
  return envelope(`Worker ${kind}`, "poc.worker", {
    id: workerEventId,
    by,
    worker: {
      id: workerId,
      name: "Mia Novak",
      role: "Painter",
      location: "York",
      status: "Active",
      email: "mia@example.com",
      country: "GB",
      startDate: "2026-02-02",
      accountId: null,
      archived: kind === "archived",
      version: 2,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
      ...worker,
    },
    ...(before ? { before } : {}),
  });
}

/** FGA, for the Events that never ask it: it fails the test if asked. */
const noFga: UserLister = {
  usersOf: (object, relation) => {
    throw new Error(`FGA was asked for ${relation} on ${object}`);
  },
};

/** The stage's Shell, which each email links into. */
const shell = "https://platform.example";

/**
 * The handler, on a stage that sends email unless told otherwise, with the
 * Maintenance switch holding `maintenance`, or nothing.
 */
const handler = ({
  sendsEmail = true,
  maintenance = {},
  users = noFga,
}: {
  sendsEmail?: boolean;
  maintenance?: MaintenanceSwitch;
  users?: UserLister;
} = {}) =>
  notificationsHandler({
    novu: () => novu,
    shellUrl: () => shell,
    sendsEmail: () => sendsEmail,
    users: () => users,
    paused: writerPaused(
      "inbox",
      maintenanceReader({ fetch: async () => JSON.stringify(maintenance) }),
    ),
    sqs: sqs as never,
    queueUrl: "https://sqs.eu-west-2.amazonaws.com/123456789012/InboxEvents",
  });

/**
 * SQS, through which a handed-back batch is put back on its queue: records
 * what it's sent.
 */
const sqs = {
  sent: [] as unknown[],
  async send(command: { input: unknown }) {
    this.sent.push(command.input);
    return {};
  },
};

// Many of these tests fail an Event on purpose, asserting it's failed for
// SQS to retry, which the subscriber logs. Any other error still fails.
const toBeRetried = /^Failed on .+ \(message-\d+\), to be retried:$/;
beforeEach(() => {
  const error = console.error;
  vi.spyOn(console, "error").mockImplementation((message, ...rest) => {
    if (!toBeRetried.test(String(message))) error(message, ...rest);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("InboxSubscriber, on an Account's Events", () => {
  it("tells the Owner which fields someone else changed, opening the Changes tab, on account-changed", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", { before: { plan: "Team", seats: 3 } }),
    );

    expect(fake.triggers).toEqual([
      {
        name: "account-changed",
        to: { subscriberId: "owner@example.com", email: "owner@example.com" },
        transactionId: `${accountEventId}:owner@example.com`,
        payload: {
          subject: "Acme Ltd",
          body: "Jane Smith changed Plan and Seats.",
          url: `https://platform.example/account/accounts/${accountId}/changes`,
          data: {
            app: "account",
            path: `/accounts/${accountId}/changes`,
            kind: "changed",
            recordId: accountId,
            fields: ["Plan", "Seats"],
            author: jane,
          },
        },
      },
    ]);
  });
});

describe("InboxSubscriber under Maintenance", () => {
  const since = "2026-12-10T09:00:00Z";

  it.each([
    ["the Inbox", { apps: { inbox: { since } } }],
    ["the suite", { suite: { since } }],
  ])(
    "hands the batch back, telling nobody, while %s is under Maintenance",
    async (_, maintenance) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const fake = fakeNovu(novu);

      await expect(
        handler({ maintenance })(
          accountEvent("changed", { before: { plan: "Team" } }),
        ),
      ).resolves.toEqual(acknowledged);

      expect(fake.triggers).toEqual([]);
      expect(sqs.sent.at(-1)).toMatchObject({ DelaySeconds: 900 });
    },
  );

  it("tells the Owner as before while only another App is under Maintenance", async () => {
    const fake = fakeNovu(novu);

    await expect(
      handler({ maintenance: { apps: { account: { since } } } })(
        accountEvent("changed", { before: { plan: "Team" } }),
      ),
    ).resolves.toEqual(acknowledged);

    expect(fake.triggers.map(({ name }) => name)).toEqual(["account-changed"]);
  });
});

// Novu has no profile for our subscribers (ADR 0021), and an email step
// needs an address: each trigger gives the subscriberId, the lowercased
// email, as the email too.
describe("InboxSubscriber's email address", () => {
  it("is each recipient's subscriberId, its lowercased email, the old Owner's too", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", {
        account: { ownerEmail: " New@Example.com " },
        before: { ownerEmail: "OLD@example.com" },
      }),
    );

    expect(fake.triggers.map(({ to }) => to)).toEqual([
      { subscriberId: "new@example.com", email: "new@example.com" },
      { subscriberId: "old@example.com", email: "old@example.com" },
    ]);
  });
});

describe("InboxSubscriber's workflow, one per App (ADR 0032)", () => {
  it("triggers account-changed for every Owner an Account's Event tells", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", {
        before: { ownerEmail: "old@example.com" },
      }),
    );

    expect(
      fake.triggers.map(({ name, to }) => [
        name,
        (to as { subscriberId: string }).subscriberId,
      ]),
    ).toEqual([
      ["account-changed", "owner@example.com"],
      ["account-changed", "old@example.com"],
    ]);
  });

  it("triggers worker-changed for every email a Worker's Event tells", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      workerEvent("changed", { before: { email: "old@example.com" } }),
    );

    expect(
      fake.triggers.map(({ name, to }) => [
        name,
        (to as { subscriberId: string }).subscriberId,
      ]),
    ).toEqual([
      ["worker-changed", "mia@example.com"],
      ["worker-changed", "old@example.com"],
    ]);
  });
});

/** Each trigger's recipient, subject, body and path, in order. */
function told(fake: ReturnType<typeof fakeNovu>) {
  return fake.triggers.map(({ to, payload }) => {
    const { subject, body, data } = payload as {
      subject: string;
      body: string;
      data: { path: string };
    };
    return {
      to: (to as { subscriberId: string }).subscriberId,
      subject,
      body,
      path: data.path,
    };
  });
}

const accountDetails = `/accounts/${accountId}`;
const accountChanges = `/accounts/${accountId}/changes`;

describe("InboxSubscriber's wording, for an Account", () => {
  it.each([
    {
      kind: "added" as const,
      body: "Jane Smith added Acme Ltd, and you own it.",
      path: accountDetails,
    },
    {
      kind: "archived" as const,
      before: { archived: false },
      body: "Jane Smith archived Acme Ltd.",
      path: accountDetails,
    },
    {
      kind: "restored" as const,
      before: { archived: true },
      body: "Jane Smith restored Acme Ltd.",
      path: accountDetails,
    },
    {
      kind: "changed" as const,
      before: { seats: 3 },
      body: "Jane Smith changed Seats.",
      path: accountChanges,
    },
    {
      kind: "changed" as const,
      before: { seats: 3, country: "PT", plan: "Team" },
      body: "Jane Smith changed Plan, Country and Seats.",
      path: accountChanges,
    },
    {
      kind: "changed" as const,
      before: {
        seats: 3,
        country: "PT",
        plan: "Team",
        name: "Acme",
        status: "Trial",
      },
      body: "Jane Smith changed Name, Plan, Status and 2 more.",
      path: accountChanges,
    },
    {
      kind: "changed" as const,
      before: {
        seats: 3,
        archived: true,
        version: 1,
        updatedAt: "2026-12-01T10:00:00.000Z",
        updatedBy: jane,
        owner: "Old Owner",
      },
      body: "Jane Smith changed Seats.",
      path: accountChanges,
    },
    {
      kind: "changed" as const,
      before: undefined,
      body: "Jane Smith changed Acme Ltd.",
      path: accountChanges,
    },
    {
      kind: "changed" as const,
      before: { archived: true },
      body: "Jane Smith changed Acme Ltd.",
      path: accountChanges,
    },
  ])(
    "$kind, with before $before: $body",
    async ({ kind, before, body, path }) => {
      const fake = fakeNovu(novu);

      await handler()(accountEvent(kind, { before }));

      expect(told(fake)).toEqual([
        { to: "owner@example.com", subject: "Acme Ltd", body, path },
      ]);
    },
  );

  it("names only the labels of the fields changed, in form order, in data", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", {
        before: { seats: 3, version: 1, name: "Acme", archived: true },
      }),
    );

    expect(fake.triggers[0].payload).toMatchObject({
      data: { fields: ["Name", "Seats"] },
    });
  });

  it("tells the new Owner and the old one when someone else changes the Owner, over the other changes", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", {
        before: { ownerEmail: "Bob@Example.com ", seats: 3 },
      }),
    );

    expect(told(fake)).toEqual([
      {
        to: "owner@example.com",
        subject: "Acme Ltd",
        body: "Jane Smith made you the Owner of Acme Ltd.",
        path: accountDetails,
      },
      {
        to: "bob@example.com",
        subject: "Acme Ltd",
        body: "Jane Smith made owner@example.com the Owner of Acme Ltd, so you no longer own it.",
        path: accountDetails,
      },
    ]);
    expect(fake.triggers.map(({ transactionId }) => transactionId)).toEqual([
      `${accountEventId}:owner@example.com`,
      `${accountEventId}:bob@example.com`,
    ]);
  });

  it("tells the new Owner of an Account that had none", async () => {
    const fake = fakeNovu(novu);

    await handler()(accountEvent("changed", { before: { ownerEmail: null } }));

    expect(told(fake)).toEqual([
      {
        to: "owner@example.com",
        subject: "Acme Ltd",
        body: "Jane Smith made you the Owner of Acme Ltd.",
        path: accountDetails,
      },
    ]);
  });

  it("tells the old Owner when someone else leaves the Account with no Owner, opening its page", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", {
        before: { ownerEmail: "Bob@Example.com", seats: 3 },
        account: { ownerEmail: null },
      }),
    );

    expect(told(fake)).toEqual([
      {
        to: "bob@example.com",
        subject: "Acme Ltd",
        body: "Jane Smith removed you as the Owner of Acme Ltd.",
        path: accountDetails,
      },
    ]);
  });

  it("treats an Owner email changed only in case as an edit, telling the one Owner", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", { before: { ownerEmail: "OWNER@example.com" } }),
    );

    expect(told(fake)).toEqual([
      {
        to: "owner@example.com",
        subject: "Acme Ltd",
        body: "Jane Smith changed Owner email.",
        path: accountChanges,
      },
    ]);
  });

  it("names the record as it is after the write", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("changed", {
        before: { name: "Acme" },
        account: { name: "Acme & Sons" },
      }),
    );

    expect(told(fake)).toEqual([
      expect.objectContaining({
        subject: "Acme & Sons",
        body: "Jane Smith changed Name.",
      }),
    ]);
  });

  it("tells nobody about an Account with no Owner email", async () => {
    const fake = fakeNovu(novu);

    await handler()(accountEvent("added", { account: { ownerEmail: null } }));
    await handler()(accountEvent("archived", { account: { ownerEmail: " " } }));

    expect(fake.triggers).toEqual([]);
  });
});

const workerDetails = `/workers/${workerId}`;
const workerChanges = `/workers/${workerId}/changes`;

describe("InboxSubscriber's wording, for a Worker", () => {
  it.each([
    {
      kind: "added" as const,
      body: "Jane Smith added you as a Worker.",
      path: workerDetails,
    },
    {
      kind: "archived" as const,
      before: { archived: false },
      body: "Jane Smith archived your Worker record.",
      path: workerDetails,
    },
    {
      kind: "restored" as const,
      before: { archived: true },
      body: "Jane Smith restored your Worker record.",
      path: workerDetails,
    },
    {
      kind: "changed" as const,
      before: { location: "Leeds", role: "Joiner" },
      body: "Jane Smith changed your Role and Location.",
      path: workerChanges,
    },
    {
      kind: "changed" as const,
      before: {
        startDate: "2026-01-01",
        location: "Leeds",
        role: "Joiner",
        accountId: null,
        version: 1,
      },
      body: "Jane Smith changed your Role, Account, Location and 1 more.",
      path: workerChanges,
    },
    {
      kind: "changed" as const,
      before: { startDate: "2026-01-01" },
      body: "Jane Smith changed your Start date.",
      path: workerChanges,
    },
    {
      kind: "changed" as const,
      before: { serviceDate: null },
      body: "Jane Smith changed your Service date.",
      path: workerChanges,
    },
    {
      kind: "changed" as const,
      before: undefined,
      body: "Jane Smith changed your Worker record.",
      path: workerChanges,
    },
  ])(
    "$kind, with before $before: $body",
    async ({ kind, before, body, path }) => {
      const fake = fakeNovu(novu);

      await handler()(workerEvent(kind, { before }));

      expect(told(fake)).toEqual([
        { to: "mia@example.com", subject: "Mia Novak", body, path },
      ]);
    },
  );

  it("tells the new email as if added, and the old that the record moved, when someone else changes the email", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      workerEvent("changed", {
        before: { email: "mia.novak@example.com", role: "Joiner" },
        worker: { email: "Mia@Example.com" },
      }),
    );

    expect(told(fake)).toEqual([
      {
        to: "mia@example.com",
        subject: "Mia Novak",
        body: "Jane Smith added you as a Worker.",
        path: workerDetails,
      },
      {
        to: "mia.novak@example.com",
        subject: "Mia Novak",
        body: "Jane Smith moved your Worker record to mia@example.com.",
        path: workerDetails,
      },
    ]);
  });

  it("triggers worker-changed, sending the Worker's data: app, path, kind, record, fields and Author", async () => {
    const fake = fakeNovu(novu);

    await handler()(workerEvent("changed", { before: { status: "Leave" } }));

    expect(fake.triggers).toEqual([
      {
        name: "worker-changed",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${workerEventId}:mia@example.com`,
        payload: {
          subject: "Mia Novak",
          body: "Jane Smith changed your Status.",
          url: `https://platform.example/worker/workers/${workerId}/changes`,
          data: {
            app: "worker",
            path: workerChanges,
            kind: "changed",
            recordId: workerId,
            fields: ["Status"],
            author: jane,
          },
        },
      },
    ]);
  });
});

describe("Who InboxSubscriber tells", () => {
  it("never tells the Author, matched by email whatever its case", async () => {
    const fake = fakeNovu(novu);
    const mia = {
      id: "auth0|mia",
      name: "Mia Novak",
      email: " MIA@example.com",
    };

    await handler()(workerEvent("changed", { by: mia, before: { role: "X" } }));
    await handler()(
      accountEvent("changed", {
        by: { ...jane, email: "Jane@Example.com" },
        account: { ownerEmail: "jane@example.com " },
        before: { seats: 1 },
      }),
    );

    expect(fake.triggers).toEqual([]);
  });

  it("tells the other Owner when the Author is one of the two", async () => {
    const fake = fakeNovu(novu);
    const bob = {
      id: "auth0|bob",
      name: "Bob Okafor",
      email: "BOB@example.com",
    };

    await handler()(
      accountEvent("changed", {
        by: bob,
        before: { ownerEmail: "bob@example.com" },
      }),
    );

    expect(told(fake)).toEqual([
      expect.objectContaining({
        to: "owner@example.com",
        body: "Bob Okafor made you the Owner of Acme Ltd.",
      }),
    ]);
  });

  it("tells the Owner when the Author's email matches nobody", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      accountEvent("added", { account: { ownerEmail: " Owner@Example.COM" } }),
    );

    expect(told(fake).map(({ to }) => to)).toEqual(["owner@example.com"]);
  });

  it("tells nobody about a System Change", async () => {
    const fake = fakeNovu(novu);

    await handler()(workerEvent("restored", { by: system }));
    await handler()(
      accountEvent("changed", {
        by: system,
        before: { ownerEmail: "bob@example.com" },
      }),
    );

    expect(fake.triggers).toEqual([]);
  });

  it("tells nobody about the Owner emails System moves for an Email change", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      workerEvent("changed", {
        by: system,
        before: { email: "old@example.com" },
        worker: { email: "new@example.com" },
      }),
    );
    await handler()(
      accountEvent("changed", {
        by: system,
        before: { ownerEmail: "old@example.com" },
        account: { ownerEmail: "new@example.com" },
      }),
    );

    expect(fake.triggers).toEqual([]);
  });

  it("tells nobody about an Event it doesn't know, and acknowledges it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fake = fakeNovu(novu);

    await handler()(envelope("Account merged", "poc.account", {}));

    expect(fake.triggers).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      'Acknowledged an Event with an unknown detail-type, "Account merged", from poc.account',
    );
  });

  it("tells nobody about an Account announced, which only refills Copies", async () => {
    const fake = fakeNovu(novu);

    await handler()(accountEvent("announced"));

    expect(fake.triggers).toEqual([]);
  });

  it("tells nobody about a Worker announced, which only refills Copies", async () => {
    const fake = fakeNovu(novu);

    await handler()(workerEvent("announced"));

    expect(fake.triggers).toEqual([]);
  });

  it.each([
    "Legal Entity added",
    "Legal Entity changed",
    "Legal Entity archived",
    "Legal Entity restored",
  ])("tells nobody about a %s", async (detailType) => {
    const fake = fakeNovu(novu);

    await handler()(
      envelope(detailType, "poc.entities", {
        id: "01KH0000000000000000000EE1",
        by: jane,
        legalEntity: {
          id: "01KH00000000000000000000E1",
          legalName: "Acme Construction Ltd",
          country: "GB",
          registrationNumber: null,
          accountId,
          archived: detailType === "Legal Entity archived",
          version: 1,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: jane,
        },
      }),
    );

    expect(fake.triggers).toEqual([]);
  });

  it("tells nobody about a Page view, which only Service keeps", async () => {
    const fake = fakeNovu(novu);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await handler()(
      envelope("Page viewed", "poc.shell", {
        id: "8c4b4a7e-2f0e-4a51-9d3e-6f1f2c3b4a5d",
        revision: 1,
        sid: "sid-jane",
        user: "auth0|jane",
        impersonator: null,
        app: "account",
        location: "/accounts",
        title: "Accounts",
        via: "app",
        tab: "tab-1",
        time: "2026-12-05T10:00:00.000Z",
        received: "2026-12-05T10:00:01.000Z",
      }),
    );

    expect(fake.triggers).toEqual([]);
  });

  it.each([
    [
      "Worker note added",
      "poc.worker",
      { worker: "01KH00000000000000000000W1" },
    ],
    [
      "Account note added",
      "poc.account",
      { account: "01KH00000000000000000000A1" },
    ],
  ])(
    "tells nobody about a %s, and acknowledges it",
    async (detailType, source, record) => {
      const fake = fakeNovu(novu);

      await expect(
        handler()(
          envelope(detailType, source, {
            id: "01KH00000000000000000000N1",
            by: jane,
            ...record,
          }),
        ),
      ).resolves.toEqual(acknowledged);

      expect(fake.triggers).toEqual([]);
    },
  );

  // Settings' alone (ADR 0042): it emails both addresses itself.
  it.each(["poc.worker", "poc.account"])(
    "tells nobody about an Email change requested from %s, and acknowledges it",
    async (source) => {
      const fake = fakeNovu(novu);

      await expect(
        handler()(
          envelope("Email change requested", source, {
            id: "01KH00000000000000000000R1",
            record: { kind: "account", id: "01KH00000000000000000000A1" },
            oldEmail: "priya@old.test",
            newEmail: "priya@new.test",
            by: jane,
          }),
        ),
      ).resolves.toEqual(acknowledged);

      expect(fake.triggers).toEqual([]);
    },
  );
});

const requestId = "01KH00000000000000000000R1";

/**
 * Settings' `Email change refused` for `reason`, answering Jane's request
 * from Account `01KH…A1` to change priya@old.test to priya@new.test.
 */
function emailChangeRefused(
  reason: string,
  { by = jane, record = { kind: "account", id: accountId } } = {},
) {
  return envelope("Email change refused", "poc.settings", {
    id: requestId,
    record,
    oldEmail: "priya@old.test",
    newEmail: "priya@new.test",
    by,
    reason,
  });
}

describe("InboxSubscriber, on Settings' Email change refused (ADR 0042)", () => {
  it("tells whoever asked, by email-change-refused under the request's id, opening the record", async () => {
    const fake = fakeNovu(novu);

    await handler()(emailChangeRefused("inUse"));

    expect(fake.triggers).toEqual([
      {
        name: "email-change-refused",
        to: { subscriberId: "jane@example.com", email: "jane@example.com" },
        transactionId: requestId,
        payload: {
          subject: "priya@old.test’s email wasn’t changed",
          body: "Another User already has priya@new.test, so nothing changed. If priya@new.test is someone else taking over, choose New Owner.",
          url: `https://platform.example/account/accounts/${accountId}`,
          data: {
            app: "account",
            path: `/accounts/${accountId}`,
            reason: "inUse",
          },
        },
      },
    ]);
  });

  it("opens a Worker it was asked from", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      emailChangeRefused("inUse", {
        record: { kind: "worker", id: workerId },
      }),
    );

    expect(fake.triggers[0].payload).toMatchObject({
      url: `https://platform.example/worker/workers/${workerId}`,
      data: { app: "worker", path: `/workers/${workerId}` },
    });
  });

  it.each([
    [
      "malformed",
      "priya@new.test isn’t an email address, so nothing changed. Check it and ask again.",
    ],
    [
      "inUse",
      "Another User already has priya@new.test, so nothing changed. If priya@new.test is someone else taking over, choose New Owner.",
    ],
    [
      "noUser",
      "No User has priya@old.test, so nobody could confirm a change to priya@new.test, and nothing changed. To make priya@new.test the Owner, choose New Owner.",
    ],
    [
      "ambiguous",
      "More than one User has priya@old.test, so Pock couldn’t tell whose email to change, and nothing changed.",
    ],
    [
      "neverSignedIn",
      "priya@old.test has never signed in, so couldn’t confirm a change to priya@new.test, and nothing changed. If priya@old.test was never right, choose New Owner.",
    ],
  ])("says why, for %s", async (reason, body) => {
    const fake = fakeNovu(novu);

    await handler()(emailChangeRefused(reason));

    expect(fake.triggers).toHaveLength(1);
    expect(fake.triggers[0].payload).toMatchObject({
      subject: "priya@old.test’s email wasn’t changed",
      body,
    });
  });

  it("sends a repeat under the same transactionId, the request's id, so Novu ignores it", async () => {
    const fake = fakeNovu(novu);

    await handler()(emailChangeRefused("noUser"));
    await handler()(emailChangeRefused("noUser"));

    expect(fake.triggers.map(({ transactionId }) => transactionId)).toEqual([
      requestId,
      requestId,
    ]);
  });

  it("tells whoever asked by email whatever its case, and moves no subscriber", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      emailChangeRefused("ambiguous", {
        by: { ...jane, email: " Jane@Example.com " },
      }),
    );

    expect(fake.triggers.map(({ to }) => to)).toEqual([
      { subscriberId: "jane@example.com", email: "jane@example.com" },
    ]);
    expect(fake.subscribers).toEqual(new Set(["jane@example.com"]));
  });
});

const syncId = "01KH0000000000000000000SY1";

/** Holidays' `Sync finished` for 2027, started by `by`, Jane unless said otherwise. */
function syncFinished({
  by = jane,
  ...detail
}: { by?: Author } & Record<string, unknown> = {}) {
  return envelope("Sync finished", "poc.holidays", {
    id: syncId,
    by,
    year: 2027,
    outcome: "finished",
    counts: { added: 312, updated: 45, dropped: 12, kept: 8 },
    countries: { done: 230, failed: 0, total: 230 },
    ...detail,
  });
}

describe("InboxSubscriber, on a Sync finished", () => {
  it("tells the Administrator who started it, by holidays-sync-finished, opening the Sync page for its year", async () => {
    const fake = fakeNovu(novu);

    await handler()(syncFinished());

    expect(fake.triggers).toEqual([
      {
        name: "holidays-sync-finished",
        to: { subscriberId: "jane@example.com", email: "jane@example.com" },
        transactionId: syncId,
        payload: {
          subject: "2027's Holidays Synced",
          body: "312 added, 45 updated and 12 dropped; 8 kept as changed by hand.",
          url: "https://platform.example/holidays/sync?year=2027",
          data: {
            app: "holidays",
            path: "/sync?year=2027",
            year: 2027,
            outcome: "finished",
          },
        },
      },
    ]);
  });
});

describe("InboxSubscriber's wording, for a Sync finished", () => {
  it.each([
    {
      outcome: "finished",
      subject: "2027's Holidays Synced",
      body: "312 added, 45 updated and 12 dropped; 8 kept as changed by hand.",
    },
    {
      outcome: "finished-with-failures",
      countries: { done: 230, failed: 3, total: 230 },
      subject: "2027's Sync finished with failures",
      body: "312 added, 45 updated and 12 dropped; 8 kept as changed by hand. 3 Countries failed.",
    },
    {
      outcome: "finished-with-failures",
      countries: { done: 230, failed: 1, total: 230 },
      subject: "2027's Sync finished with failures",
      body: "312 added, 45 updated and 12 dropped; 8 kept as changed by hand. 1 Country failed.",
    },
    {
      outcome: "failed",
      reason: "licence",
      countries: { done: 40, failed: 0, total: 230 },
      subject: "2027's Sync failed",
      body: "It stopped after 40 of 230 Countries: HolidayAPI refused our licence.",
    },
    {
      outcome: "failed",
      reason: "key-refused",
      countries: { done: 0, failed: 0, total: 230 },
      subject: "2027's Sync failed",
      body: "It stopped after 0 of 230 Countries: our key was refused.",
    },
    {
      outcome: "failed",
      reason: "other",
      countries: { done: 40, failed: 2, total: 230 },
      subject: "2027's Sync failed",
      body: "It stopped after 40 of 230 Countries: something went wrong.",
    },
    {
      outcome: "failed",
      reason: "quota-on-fire",
      countries: { done: 40, failed: 0, total: 230 },
      subject: "2027's Sync failed",
      body: "It stopped after 40 of 230 Countries: something went wrong.",
    },
    {
      outcome: "failed",
      countries: { done: 40, failed: 0, total: 230 },
      subject: "2027's Sync failed",
      body: "It stopped after 40 of 230 Countries: something went wrong.",
    },
  ])(
    "says $subject / $body ($outcome, $reason)",
    async ({ subject, body, ...detail }) => {
      const fake = fakeNovu(novu);

      await handler()(syncFinished(detail));

      expect(told(fake)).toEqual([
        { to: "jane@example.com", subject, body, path: "/sync?year=2027" },
      ]);
    },
  );

  it("opens the Sync page for the Sync's own year", async () => {
    const fake = fakeNovu(novu);

    await handler()(syncFinished({ year: 2031 }));

    expect(told(fake)).toEqual([
      expect.objectContaining({
        subject: "2031's Holidays Synced",
        path: "/sync?year=2031",
      }),
    ]);
  });
});

describe("Who InboxSubscriber tells about a Sync finished", () => {
  it("tells only the Administrator who started it, by email whatever its case", async () => {
    const fake = fakeNovu(novu);

    await handler()(
      syncFinished({ by: { ...jane, email: "  Jane@Example.COM " } }),
    );

    expect(told(fake).map(({ to }) => to)).toEqual(["jane@example.com"]);
  });

  it("tells nobody when System started it", async () => {
    const fake = fakeNovu(novu);

    await handler()(syncFinished({ by: system }));

    expect(fake.triggers).toEqual([]);
  });

  it.each(["Holidays changed", "Holidays announced"])(
    "tells nobody about a %s, a Country-year's snapshot for Entities' Copy, and acknowledges it",
    async (detailType) => {
      const fake = fakeNovu(novu);

      await expect(
        handler()(
          envelope(detailType, "poc.holidays", {
            id: "01KH00000000000000000000H1",
            country: "GB",
            year: 2027,
            version: 2,
            holidays: [
              { name: "Good Friday", date: "2027-03-26", regions: [] },
            ],
          }),
        ),
      ).resolves.toEqual(acknowledged);

      expect(fake.triggers).toEqual([]);
    },
  );

  it.each([
    "Working week added",
    "Working week changed",
    "Working week announced",
  ])(
    "tells nobody about a %s from Holidays, and acknowledges it",
    async (detailType) => {
      const fake = fakeNovu(novu);

      await expect(
        handler()(
          envelope(detailType, "poc.holidays", {
            id: "01KH00000000000000000000H2",
            by: jane,
            workingWeek: {
              id: "01KH00000000000000000000K1",
              country: "AE",
              days: [1, 2, 3, 4, 5],
              removed: false,
              version: 2,
              updatedAt: "2026-12-05T10:00:00.000Z",
              updatedBy: jane,
            },
          }),
        ),
      ).resolves.toEqual(acknowledged);

      expect(fake.triggers).toEqual([]);
    },
  );

  it("sends a repeat under the same transactionId, the Sync's id, so Novu ignores it", async () => {
    const fake = fakeNovu(novu);

    await handler()(syncFinished());
    await handler()(syncFinished());

    expect(fake.triggers.map(({ transactionId }) => transactionId)).toEqual([
      syncId,
      syncId,
    ]);
  });

  it("throws when Novu refuses, so the Event is retried", async () => {
    const fake = fakeNovu(novu);
    fake.refuseNext(500, "POST", "/v1/events/trigger");

    await expect(failed(handler()(syncFinished()))).rejects.toThrow("500");
  });
});

const timeOffEventId = "01KH0000000000000000000ET1";
const timeOffId = "01KH00000000000000000000F1";

/** A Time off Event from Time: Mia's Annual leave, by `by`, Jane unless said otherwise. */
function timeOffEvent(
  detailType: string,
  {
    by = jane,
    timeOff = {},
    before,
    ...rest
  }: {
    by?: Author;
    timeOff?: Record<string, unknown>;
    before?: Record<string, unknown>;
    workerName?: string;
    approval?: RequestApproval;
  } = {},
) {
  return envelope(detailType, "poc.time", {
    id: timeOffEventId,
    by,
    timeOff: {
      id: timeOffId,
      workerId,
      typeId: "01KH00000000000000000000T1",
      state: "requested",
      firstDay: "2027-03-03",
      lastDay: "2027-03-07",
      startsAfternoon: false,
      endsMorning: false,
      days: 5,
      version: 1,
      updatedAt: "2027-02-01T10:00:00.000Z",
      updatedBy: by,
      ...timeOff,
    },
    typeName: "Annual leave",
    ...(before ? { before } : {}),
    ...rest,
  });
}

/** FGA's ListUsers, from who holds each `relation object`. */
function fga(holders: Record<string, string[]>): UserLister {
  return {
    usersOf: async (object, relation) => holders[`${relation} ${object}`] ?? [],
  };
}

/** Mia is the Worker, and Tom her Account's Approver. */
const miasTeam = fga({
  [`owner worker:${workerId}`]: ["mia@example.com"],
  [`account_approver worker:${workerId}`]: ["tom@example.com"],
});

describe("InboxSubscriber, on Entities' Events (ADR 0116)", () => {
  const eventId = "01KH0000000000000000000EM1";
  const teamId = "01KH00000000000000000000P1";

  /** UK Operations, which `by` added Tom to. */
  const tomAdded = (detailType: string, by = jane) =>
    envelope(detailType, "poc.entities", {
      id: eventId,
      by,
      operationsTeam: {
        id: teamId,
        name: "UK Operations",
        country: "GB",
        region: null,
        members: [{ email: "tom@example.com" }],
        archived: false,
        version: 2,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
      before: { members: [] },
    });

  it("tells whoever was added by access-given, emailing a link into Files", async () => {
    const fake = fakeNovu(novu);

    await handler()(tomAdded("Operations team changed"));

    expect(fake.triggers).toEqual([
      {
        name: "access-given",
        to: { subscriberId: "tom@example.com", email: "tom@example.com" },
        transactionId: `${eventId}:tom@example.com`,
        payload: {
          subject: "You now have access to UK Operations’ files",
          body: expect.stringContaining("added you to UK Operations"),
          url: "https://platform.example/files",
          data: { app: "files", path: "/" },
        },
      },
    ]);
  });

  it("tells Administrators of a reminder by entities-changed", async () => {
    const fake = fakeNovu(novu);

    await handler({
      users: fga({ "administrator platform:poc": ["tom@example.com"] }),
    })(
      envelope("Overseas basis review due", "poc.entities", {
        id: eventId,
        by: system,
        payrollProviderId: teamId,
        payrollProviderName: "Liffey Payroll",
        overseasBasis: { country: "IE", reviewDate: "2027-03-04" },
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        name: "entities-changed",
        transactionId: `${eventId}:tom@example.com`,
      }),
    ]);
  });

  it("tells whoever started a Bulk generation when it ends, each time it does, linking to its page", async () => {
    const fake = fakeNovu(novu);
    const bulkGenerationId = "01KH00000000000000000000B1";
    const stoppedId = "01KH0000000000000000000EM2";
    const ended = (id: string, outcome: string, done: number) =>
      envelope("Bulk generation ended", "poc.entities", {
        id,
        by: jane,
        bulkGenerationId,
        outcome,
        cycles: { total: 12, done, problems: 0 },
      });

    await handler()(ended(stoppedId, "stopped", 5));
    await handler()(ended(eventId, "finished", 12));

    expect(fake.triggers).toEqual(
      [stoppedId, eventId].map((id) =>
        expect.objectContaining({
          name: "entities-changed",
          to: { subscriberId: "jane@example.com", email: "jane@example.com" },
          transactionId: `${id}:jane@example.com`,
          payload: expect.objectContaining({
            url: `https://platform.example/entities/schedules/bulk-generations/${bulkGenerationId}`,
          }),
        }),
      ),
    );
  });

  it("tells nobody of a team announced again", async () => {
    const fake = fakeNovu(novu);

    await expect(
      handler()(tomAdded("Operations team announced")),
    ).resolves.toEqual(acknowledged);

    expect(fake.triggers).toEqual([]);
  });
});

describe("InboxSubscriber, on Files' Events (ADR 0116)", () => {
  const eventId = "01KH0000000000000000000EF1";
  const transferId = "01KH00000000000000000000X1";
  const teamId = "01KH00000000000000000000P1";

  /** Two files Mia sent UK Operations, of which Tom is the only member. */
  function filesEvent(detailType: string, by = system) {
    return envelope(detailType, "poc.files", {
      id: eventId,
      by,
      transferId,
      transfer: {
        direction: "in",
        counterparty: { type: "worker", id: workerId, name: "Mia Novak" },
        operationsTeam: { id: teamId, name: "UK Operations" },
        legalEntity: null,
        fileRequestId: null,
        fileCount: 2,
        status: "available",
        sentAt: "2026-12-05T10:00:00.000Z",
        expiresOn: "2027-01-04",
      },
    });
  }

  const both = fga({
    [`can_exchange_files operations_team:${teamId}`]: ["tom@example.com"],
    [`can_exchange_files worker:${workerId}`]: ["mia@example.com"],
  });

  it("tells our team by files-changed, opening the Transfer", async () => {
    const fake = fakeNovu(novu);

    await handler({ users: both })(filesEvent("Transfer available"));

    expect(fake.triggers).toEqual([
      {
        name: "files-changed",
        to: { subscriberId: "tom@example.com", email: "tom@example.com" },
        transactionId: `${eventId}:tom@example.com`,
        payload: {
          subject: "Files from Mia Novak",
          body: "Mia Novak sent UK Operations 2 files.",
          url: `https://platform.example/files/transfers/${transferId}`,
          data: { app: "files", path: `/transfers/${transferId}` },
        },
      },
    ]);
  });

  it("tells a Worker of a possible mistake by files-critical, opening their one page", async () => {
    const fake = fakeNovu(novu);

    await handler({ users: both })(filesEvent("Transfer reported", jane));

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        name: "files-critical",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        payload: expect.objectContaining({
          url: "https://platform.example/files/your-files",
        }),
      }),
    ]);
  });

  it("acknowledges one it doesn't know yet, telling nobody", async () => {
    const fake = fakeNovu(novu);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(
      await handler({ users: both })(filesEvent("Transfer framed")),
    ).toEqual(acknowledged);
    expect(fake.triggers).toEqual([]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(filesEvent("Transfer available"))),
    ).rejects.toThrow(FgaUnavailable);
  });
});

describe("InboxSubscriber, on Time's Time off Events (ADR 0072)", () => {
  it("tells the Approvers FGA names of a request, by time-requests, opening it on the Worker's page in Team", async () => {
    const fake = fakeNovu(novu);
    const mia = {
      id: "auth0|mia",
      name: "Mia Novak",
      email: "mia@example.com",
    };

    await handler({ users: miasTeam })(
      timeOffEvent("Time off added", { by: mia }),
    );

    expect(fake.triggers).toEqual([
      {
        name: "time-requests",
        to: { subscriberId: "tom@example.com", email: "tom@example.com" },
        transactionId: `${timeOffEventId}:tom@example.com`,
        payload: {
          subject: "A request needs you",
          body: "Mia Novak asks for Annual leave, 3–7 March (5 days).",
          url: `https://platform.example/time/team/${workerId}?timeoff=${timeOffId}`,
          data: {
            app: "time",
            path: `/team/${workerId}?timeoff=${timeOffId}`,
            timeOffId,
          },
        },
      },
    ]);
  });

  it("tells a step's Approvers of a request System brought to it (ADR 0126)", async () => {
    const fake = fakeNovu(novu);
    const users = fga({
      [`owner worker:${workerId}`]: ["mia@example.com"],
      [`can_approve_as_hr_manager worker:${workerId}`]: ["tom@example.com"],
    });

    await handler({ users })(
      timeOffEvent("Time off changed", {
        by: system,
        timeOff: { days: 4, version: 2 },
        before: { days: 5 },
        workerName: "Mia Novak",
        approval: {
          waitsFor: ["hr_manager"],
          passedBy: [],
          reason: "length_changed",
        },
      }),
    );

    expect(fake.triggers).toMatchObject([
      {
        name: "time-requests",
        to: { subscriberId: "tom@example.com" },
        payload: {
          subject: "A request needs you",
          body: "Mia Novak’s request for Annual leave changed length. It’s now 3–7 March (4 days).",
        },
      },
    ]);
  });

  it("tells the Worker what an Approver did, by time-off, opening it in My time off", async () => {
    const fake = fakeNovu(novu);

    await handler({ users: miasTeam })(
      timeOffEvent("Time off changed", {
        timeOff: { state: "approved", version: 2 },
        before: { state: "requested" },
      }),
    );

    expect(fake.triggers).toEqual([
      {
        name: "time-off",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${timeOffEventId}:mia@example.com`,
        payload: {
          subject: "Your Annual leave",
          body: "Jane Smith approved your Annual leave, 3–7 March.",
          url: `https://platform.example/time/my-time-off?timeoff=${timeOffId}`,
          data: {
            app: "time",
            path: `/my-time-off?timeoff=${timeOffId}`,
            timeOffId,
          },
        },
      },
    ]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(timeOffEvent("Time off added"))),
    ).rejects.toThrow(FgaUnavailable);
  });

  it("never hears Time off announced again, asking FGA nothing", async () => {
    const fake = fakeNovu(novu);

    expect(await handler()(timeOffEvent("Time off announced"))).toEqual(
      acknowledged,
    );
    expect(fake.triggers).toEqual([]);
  });

  it.each(["Type added", "Type changed", "Type announced"])(
    "never hears a %s, asking FGA nothing",
    async (detailType) => {
      const fake = fakeNovu(novu);

      const response = await handler()(
        envelope(detailType, "poc.time", {
          id: timeOffEventId,
          by: jane,
          type: {
            id: "01KH00000000000000000000T1",
            name: "Annual leave",
            family: "leave",
            archived: false,
            version: 1,
            updatedAt: "2027-02-01T10:00:00.000Z",
            updatedBy: jane,
          },
        }),
      );

      expect(response).toEqual(acknowledged);
      expect(fake.triggers).toEqual([]);
    },
  );
});

const carryOverEventId = "01KH0000000000000000000EC1";
const carryOverId = "01KH00000000000000000000C1";

/** Time's reminder that Mia's carried-over Annual leave is about to Lapse. */
function carryOverExpiring({
  unusedDays = 3,
  lastDay = "2027-03-31",
  protectedBy,
  carriedFromYear,
  carriedFrom,
  hours,
  unit,
}: {
  unusedDays?: number;
  lastDay?: string;
  protectedBy?: string;
  /** The Leave year the days were carried from, where Time names it. */
  carriedFromYear?: number;
  /** That Leave year's first and last days, where Time gives them. */
  carriedFrom?: { firstDay: string; lastDay: string };
  /** In a Type counted in hours, the minutes unused, in place of days. */
  hours?: number;
  /** What `unusedDays` are in, where Time says. */
  unit?: string;
} = {}) {
  return envelope("Carry-over expiring", "poc.time", {
    id: carryOverEventId,
    by: system,
    carryOverId,
    workerId,
    typeId: "01KH00000000000000000000T1",
    typeName: "Annual leave",
    ...(hours === undefined
      ? { unusedDays, ...(unit === undefined ? {} : { unit }) }
      : { unit: "hours", unusedMinutes: hours }),
    lastDay,
    ...(protectedBy ? { protectedBy } : {}),
    ...(carriedFromYear === undefined ? {} : { carriedFromYear }),
    ...(carriedFrom ? { carriedFrom } : {}),
  });
}

/**
 * FGA's ListUsers over Mia's team, recording what it was asked: Mia owns
 * her Worker, Tom approves for her Account, and Alice is an Administrator.
 */
function miasTeamAsked() {
  const asked: string[] = [];
  const holders: Record<string, string[]> = {
    [`owner worker:${workerId}`]: ["Mia@Example.com"],
    [`account_approver worker:${workerId}`]: ["tom@example.com"],
    "administrator platform:poc": ["alice@example.com"],
  };
  const users: UserLister = {
    usersOf: async (object, relation) => {
      asked.push(`${relation} ${object}`);
      return holders[`${relation} ${object}`] ?? [];
    },
  };
  return { users, asked };
}

describe("InboxSubscriber, on Time's Carry-over expiring (ADR 0074)", () => {
  it("tells the Worker alone, by time-off, that carried-over days lapse, opening My time off", async () => {
    const fake = fakeNovu(novu);
    const { users, asked } = miasTeamAsked();

    expect(await handler({ users })(carryOverExpiring())).toEqual(acknowledged);

    expect(fake.triggers).toEqual([
      {
        name: "time-off",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${carryOverEventId}:mia@example.com`,
        payload: {
          subject: "Your Annual leave carried over",
          body: "3 days of Annual leave carried over lapse after 31 March.",
          url: "https://platform.example/time/my-time-off",
          data: { app: "time", path: "/my-time-off", carryOverId },
        },
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it.each([
    [1, "1 day of Annual leave carried over lapses after 5 January."],
    [0.5, "Half a day of Annual leave carried over lapses after 5 January."],
    [2.5, "2.5 days of Annual leave carried over lapse after 5 January."],
  ])("words %d unused days", async (unusedDays, body) => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({ unusedDays, lastDay: "2028-01-05" }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({ payload: expect.objectContaining({ body }) }),
    ]);
  });

  it.each([
    [2250, "37h 30m of Annual leave carried over lapse after 5 January."],
    [60, "1h of Annual leave carried over lapses after 5 January."],
    [30, "30m of Annual leave carried over lapse after 5 January."],
  ])("words %d unused minutes of a Type in hours", async (hours, body) => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({ hours, lastDay: "2028-01-05" }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({ payload: expect.objectContaining({ body }) }),
    ]);
  });

  it.each([
    [
      10,
      "10 calendar days of Annual leave carried over lapse after 5 January.",
    ],
    [1, "1 calendar day of Annual leave carried over lapses after 5 January."],
  ])("names %d unused calendar days as such", async (unusedDays, body) => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        unusedDays,
        unit: "calendarDays",
        lastDay: "2028-01-05",
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({ payload: expect.objectContaining({ body }) }),
    ]);
  });

  it.each([
    [{}, "Some Annual leave carried over lapses after 31 March."],
    [
      { carriedFromYear: 2026 },
      "Some Annual leave carried from 2026 must be used by 31 March.",
    ],
  ])(
    "still tells the Worker, giving no figure, in a unit it doesn't know: %o",
    async (from, body) => {
      const fake = fakeNovu(novu);
      const { users } = miasTeamAsked();

      expect(
        await handler({ users })(
          carryOverExpiring({ ...from, unit: "fortnights" }),
        ),
      ).toEqual(acknowledged);

      expect(fake.triggers).toEqual([
        expect.objectContaining({ payload: expect.objectContaining({ body }) }),
      ]);
    },
  );

  it("words unused hours protected by another Type", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        hours: 9000,
        lastDay: "2027-12-31",
        protectedBy: "Maternity leave",
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          body: "150h of Annual leave protected by Maternity leave lapse after 31 December.",
        }),
      }),
    ]);
  });

  it.each([
    [
      20,
      "20 days of Annual leave protected by Maternity leave lapse after 31 December.",
    ],
    [
      1,
      "1 day of Annual leave protected by Maternity leave lapses after 31 December.",
    ],
  ])(
    "says which Type protected %d days about to lapse",
    async (unusedDays, body) => {
      const fake = fakeNovu(novu);
      const { users } = miasTeamAsked();

      await handler({ users })(
        carryOverExpiring({
          unusedDays,
          lastDay: "2027-12-31",
          protectedBy: "Maternity leave",
        }),
      );

      expect(fake.triggers).toEqual([
        expect.objectContaining({ payload: expect.objectContaining({ body }) }),
      ]);
    },
  );

  it("says the year Protected days came from, and the Type that protected them, where Time names both", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        unusedDays: 20,
        lastDay: "2027-12-31",
        protectedBy: "Maternity leave",
        carriedFromYear: 2026,
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          subject: "Your Annual leave protected by Maternity leave",
          body: "20 days of Annual leave carried from 2026 and protected by Maternity leave must be used by 31 December.",
        }),
      }),
    ]);
  });

  it("names the protecting Type in the subject of Protected days about to lapse", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        unusedDays: 20,
        lastDay: "2027-12-31",
        protectedBy: "Maternity leave",
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          subject: "Your Annual leave protected by Maternity leave",
        }),
      }),
    ]);
  });

  it("says the year carried days came from, where Time names it (ADR 0088)", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        unusedDays: 3,
        lastDay: "2028-12-31",
        carriedFromYear: 2026,
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          subject: "Your Annual leave carried from 2026",
          body: "3 days of Annual leave carried from 2026 must be used by 31 December.",
        }),
      }),
    ]);
  });

  it("says carried days from a named year must be used by their last day, in hours too", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        lastDay: "2028-12-31",
        carriedFromYear: 2027,
        hours: 60,
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          body: "1h of Annual leave carried from 2027 must be used by 31 December.",
        }),
      }),
    ]);
  });

  it.each([
    {
      leaveYear: "crosses a calendar year",
      carriedFromYear: 2026,
      carriedFrom: { firstDay: "2026-07-15", lastDay: "2027-07-14" },
      from: "carried from the year to 14 Jul 2027",
    },
    {
      leaveYear: "ends in September",
      carriedFromYear: 2025,
      carriedFrom: { firstDay: "2025-10-01", lastDay: "2026-09-30" },
      from: "carried from the year to 30 Sep 2026",
    },
    {
      leaveYear: "runs from 1 January to 31 December",
      carriedFromYear: 2026,
      carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      from: "carried from 2026",
    },
    {
      leaveYear: "is cut down, and ends on 31 December",
      carriedFromYear: 2026,
      carriedFrom: { firstDay: "2026-04-01", lastDay: "2026-12-31" },
      from: "carried from the year to 31 Dec 2026",
    },
    {
      leaveYear: "is cut down, and starts on 1 January",
      carriedFromYear: 2026,
      carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-03-31" },
      from: "carried from the year to 31 Mar 2026",
    },
  ])(
    "says $from where the Leave year $leaveYear",
    async ({ carriedFromYear, carriedFrom, from }) => {
      const fake = fakeNovu(novu);
      const { users } = miasTeamAsked();

      await handler({ users })(
        carryOverExpiring({
          lastDay: "2027-10-14",
          carriedFromYear,
          carriedFrom,
        }),
      );

      expect(fake.triggers).toEqual([
        expect.objectContaining({
          payload: expect.objectContaining({
            subject: `Your Annual leave ${from}`,
            body: `3 days of Annual leave ${from} must be used by 14 October.`,
          }),
        }),
      ]);
    },
  );

  it("names the Leave year of Protected days by its last day too", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      carryOverExpiring({
        unusedDays: 20,
        lastDay: "2028-07-14",
        protectedBy: "Maternity leave",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-07-15", lastDay: "2027-07-14" },
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          subject: "Your Annual leave protected by Maternity leave",
          body: "20 days of Annual leave carried from the year to 14 Jul 2027 and protected by Maternity leave must be used by 14 July.",
        }),
      }),
    ]);
  });

  it("tells nobody when the Worker has no Owner, not even an Approver or Administrator", async () => {
    const fake = fakeNovu(novu);
    const asked: string[] = [];
    const users: UserLister = {
      usersOf: async (object, relation) => {
        asked.push(`${relation} ${object}`);
        return relation === "owner" ? [] : ["tom@example.com"];
      },
    };

    expect(await handler({ users })(carryOverExpiring())).toEqual(acknowledged);
    expect(fake.triggers).toEqual([]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(carryOverExpiring())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

const timesheetEventId = "01KH0000000000000000000ED1";

/** Mia's 3 March 2027, saved by `by`, Jane unless said otherwise. */
function timesheetDayChanged({
  by = jane,
  before,
  reason,
}: {
  by?: Author;
  before?: Record<string, unknown>;
  reason?: string;
} = {}) {
  return envelope("Timesheet day changed", "poc.time", {
    id: timesheetEventId,
    by,
    timesheetDay: {
      workerId,
      date: "2027-03-03",
      version: before ? 2 : 1,
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      updatedAt: "2027-03-08T10:00:00.000Z",
      updatedBy: by,
    },
    ...(before ? { before } : {}),
    ...(reason ? { reason } : {}),
  });
}

describe("InboxSubscriber, on Time's Timesheet day changed", () => {
  it("tells the Worker alone of an Approver's Correction, by time-off, opening its week in My timesheet", async () => {
    const fake = fakeNovu(novu);
    const { users, asked } = miasTeamAsked();

    expect(
      await handler({ users })(
        timesheetDayChanged({
          before: { notWorked: true, stretches: [] },
          reason: "She worked the morning.",
        }),
      ),
    ).toEqual(acknowledged);

    expect(fake.triggers).toEqual([
      {
        name: "time-off",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${timesheetEventId}:mia@example.com`,
        payload: {
          subject: "Your timesheet",
          body: "Jane Smith corrected your timesheet for 3 March. Reason: She worked the morning.",
          url: "https://platform.example/time/my-timesheet?week=2027-03-01",
          data: {
            app: "time",
            path: "/my-timesheet?week=2027-03-01",
            date: "2027-03-03",
          },
        },
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it("tells nobody of the Worker's own save, Approvers included", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();
    const mia = {
      id: "auth0|mia",
      name: "Mia Novak",
      email: "mia@example.com",
    };

    expect(await handler({ users })(timesheetDayChanged({ by: mia }))).toEqual(
      acknowledged,
    );
    expect(fake.triggers).toEqual([]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(timesheetDayChanged())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

const requirementEventId = "01KH0000000000000000000RQ1";

/**
 * Time's reminder that nothing Mia has booked meets her Annual leave's 3
 * weeks in summer, for the Leave year from 1 September 2026, by the
 * calendar year here unless `leaveYear` or `season` say otherwise.
 */
function requirementNotYetBooked({
  leaveYear = { firstDay: "2027-01-01", lastDay: "2027-12-31" },
  season = { firstDay: "2027-05-01", lastDay: "2027-09-30" },
  rule = "3 weeks in one go between 1 May and 30 Sep",
  lastStart = "2027-09-10",
  workerName = "Mia Jensen",
  stillToBook,
}: {
  leaveYear?: { firstDay: string; lastDay: string };
  season?: { firstDay: string; lastDay: string } | null;
  rule?: string;
  lastStart?: string;
  workerName?: string;
  stillToBook?: string;
} = {}) {
  return envelope("Requirement not yet booked", "poc.time", {
    id: requirementEventId,
    by: system,
    workerId,
    workerName,
    typeId: "01KH00000000000000000000T1",
    typeName: "Annual leave",
    leaveYear,
    rule,
    ...(season ? { season } : {}),
    ...(stillToBook ? { stillToBook } : {}),
    lastStart,
    paths: { worker: "/my-time-off", approvers: `/team/${workerId}` },
  });
}

describe("InboxSubscriber, on Time's Requirement not yet booked", () => {
  it("tells the Worker, opening My time off, and each of their Approvers, opening the Worker's page in Team, by time-off", async () => {
    const fake = fakeNovu(novu);
    const { users, asked } = miasTeamAsked();

    expect(await handler({ users })(requirementNotYetBooked())).toEqual(
      acknowledged,
    );

    expect(fake.triggers).toEqual([
      {
        name: "time-off",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${requirementEventId}:mia@example.com`,
        payload: {
          subject: "Your Annual leave not yet booked",
          body: "Your Annual leave has nothing booked yet for 3 weeks in one go between 1 May and 30 Sep. The last day it could start is 10 September.",
          url: "https://platform.example/time/my-time-off",
          data: { app: "time", path: "/my-time-off", workerId },
        },
      },
      {
        name: "time-off",
        to: { subscriberId: "tom@example.com", email: "tom@example.com" },
        transactionId: `${requirementEventId}:tom@example.com`,
        payload: {
          subject: "Mia Jensen’s Annual leave not yet booked",
          body: "Mia Jensen’s Annual leave has nothing booked yet for 3 weeks in one go between 1 May and 30 Sep. The last day it could start is 10 September.",
          url: `https://platform.example/time/team/${workerId}`,
          data: { app: "time", path: `/team/${workerId}`, workerId },
        },
      },
    ]);
    expect(asked).toEqual([
      `owner worker:${workerId}`,
      `account_approver worker:${workerId}`,
    ]);
  });

  it("names the Leave year it's for when its Season runs past that year's end", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      requirementNotYetBooked({
        leaveYear: { firstDay: "2026-09-01", lastDay: "2027-08-31" },
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          body: "Your Annual leave for the year to 31 August 2027 has nothing booked yet for 3 weeks in one go between 1 May and 30 Sep. The last day it could start is 10 September.",
        }),
      }),
      expect.objectContaining({
        payload: expect.objectContaining({
          body: "Mia Jensen’s Annual leave for the year to 31 August 2027 has nothing booked yet for 3 weeks in one go between 1 May and 30 Sep. The last day it could start is 10 September.",
        }),
      }),
    ]);
  });

  it("words a Requirement without a Season, inside its Leave year", async () => {
    const fake = fakeNovu(novu);
    const { users } = miasTeamAsked();

    await handler({ users })(
      requirementNotYetBooked({
        season: null,
        rule: "2 weeks in one go",
        lastStart: "2027-12-06",
      }),
    );

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          body: "Your Annual leave has nothing booked yet for 2 weeks in one go. The last day it could start is 6 December.",
        }),
      }),
      expect.objectContaining({
        payload: expect.objectContaining({
          body: "Mia Jensen’s Annual leave has nothing booked yet for 2 weeks in one go. The last day it could start is 6 December.",
        }),
      }),
    ]);
  });

  it.each([
    ["partly booked", "1.5 weeks", "2027-08-10", "10 August"],
    ["with nothing booked", "4 weeks", "2027-07-22", "22 July"],
  ])(
    "says how much of a total %s is still to book, and the last day that would fit",
    async (_, stillToBook, lastStart, lastStartSaid) => {
      const fake = fakeNovu(novu);
      const { users } = miasTeamAsked();

      await handler({ users })(
        requirementNotYetBooked({
          season: null,
          rule: "4 weeks in the Leave year",
          stillToBook,
          lastStart,
        }),
      );

      expect(fake.triggers).toEqual([
        expect.objectContaining({
          to: { subscriberId: "mia@example.com", email: "mia@example.com" },
          payload: {
            subject: "Your Annual leave still to book",
            body: `Your Annual leave still needs ${stillToBook} booked for 4 weeks in the Leave year. The last day it could start and still fit is ${lastStartSaid}.`,
            url: "https://platform.example/time/my-time-off",
            data: { app: "time", path: "/my-time-off", workerId },
          },
        }),
        expect.objectContaining({
          to: { subscriberId: "tom@example.com", email: "tom@example.com" },
          payload: {
            subject: "Mia Jensen’s Annual leave still to book",
            body: `Mia Jensen’s Annual leave still needs ${stillToBook} booked for 4 weeks in the Leave year. The last day it could start and still fit is ${lastStartSaid}.`,
            url: `https://platform.example/time/team/${workerId}`,
            data: { app: "time", path: `/team/${workerId}`, workerId },
          },
        }),
      ]);
    },
  );

  it("tells the HR team members who cover the Worker, and no Administrator, when their Account gives no other Approver", async () => {
    const fake = fakeNovu(novu);
    const holders: Record<string, string[]> = {
      owner: ["mia@example.com"],
      account_approver: ["mia@example.com"],
      covered_by_hr: ["mia@example.com", "hana@example.com"],
      administrator: ["alice@example.com"],
    };
    const users: UserLister = {
      usersOf: async (_, relation) => holders[relation] ?? [],
    };

    await handler({ users })(requirementNotYetBooked());

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        to: expect.objectContaining({ subscriberId: "mia@example.com" }),
      }),
      expect.objectContaining({
        to: expect.objectContaining({ subscriberId: "hana@example.com" }),
        payload: expect.objectContaining({
          data: { app: "time", path: `/team/${workerId}`, workerId },
        }),
      }),
    ]);
  });

  it("tells the Administrators instead when the Worker has no other Approver, never the Worker twice", async () => {
    const fake = fakeNovu(novu);
    const asked: string[] = [];
    const users: UserLister = {
      usersOf: async (object, relation) => {
        asked.push(`${relation} ${object}`);
        if (relation === "owner") return ["mia@example.com"];
        if (relation === "account_approver") return ["MIA@example.com"];
        if (relation === "covered_by_hr") return ["MIA@example.com"];
        return ["alice@example.com", "mia@example.com"];
      },
    };

    await handler({ users })(requirementNotYetBooked());

    expect(fake.triggers).toEqual([
      expect.objectContaining({
        to: expect.objectContaining({ subscriberId: "mia@example.com" }),
      }),
      expect.objectContaining({
        to: expect.objectContaining({ subscriberId: "alice@example.com" }),
      }),
    ]);
    expect(asked).toEqual([
      `owner worker:${workerId}`,
      `account_approver worker:${workerId}`,
      `covered_by_hr worker:${workerId}`,
      "administrator platform:poc",
    ]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(requirementNotYetBooked())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

const awaitingEventId = "01KH0000000000000000000AW1";

/** Time's reminder that Mia's request for Annual leave still waits. */
function awaitingApproval({
  approval = { waitsFor: ["workforce_manager", "hr_team"], passedBy: [] },
  reminder = "usual",
  workerName = "Mia Novak",
}: {
  approval?: RequestApproval;
  reminder?: string;
  workerName?: string;
} = {}) {
  return envelope("Time off awaiting approval", "poc.time", {
    id: awaitingEventId,
    by: system,
    timeOff: {
      id: timeOffId,
      workerId,
      typeId: "01KH00000000000000000000T1",
      state: "requested",
      firstDay: "2027-03-03",
      lastDay: "2027-03-07",
      startsAfternoon: false,
      endsMorning: false,
      days: 5,
      version: 1,
      updatedAt: "2027-02-01T10:00:00.000Z",
      updatedBy: jane,
    },
    approval,
    reminder,
    workerName,
    typeName: "Annual leave",
    unit: "days",
  });
}

describe("InboxSubscriber, on Time's Time off awaiting approval (ADR 0126)", () => {
  /** Mia is the Worker, Wes and Olga Workforce managers, Hana the HR team. */
  const holders = {
    [`owner worker:${workerId}`]: ["mia@example.com"],
    [`can_approve_as_workforce_manager worker:${workerId}`]: [
      "wes@example.com",
      "olga@example.com",
    ],
    [`can_approve_as_hr_team worker:${workerId}`]: ["Hana@example.com"],
    [`can_approve_as_hr_manager worker:${workerId}`]: ["hugo@example.com"],
    "administrator platform:poc": ["alice@example.com", "mia@example.com"],
  };

  const remind = async (
    event: Parameters<typeof awaitingApproval>[0] = {},
    held: Record<string, string[]> = holders,
  ) => {
    const fake = fakeNovu(novu);
    expect(
      await handler({ users: fga(held) })(awaitingApproval(event)),
    ).toEqual(acknowledged);
    return fake.triggers.map(({ to, payload, ...rest }) => ({
      ...rest,
      to: (to as { subscriberId: string }).subscriberId,
      ...(payload as { subject: string; body: string }),
    }));
  };

  it("reminds everyone who may pass the step at once, the HR team included, by time-requests, opening it in Team", async () => {
    const told = await remind();

    expect(told.map(({ to }) => to)).toEqual([
      "wes@example.com",
      "olga@example.com",
      "hana@example.com",
    ]);
    expect(told[0]).toEqual({
      name: "time-requests",
      to: "wes@example.com",
      transactionId: `${awaitingEventId}:wes@example.com`,
      subject: "A request still needs you",
      body: "Mia Novak’s request for Annual leave, 3–7 March (5 days), still needs a decision.",
      url: `https://platform.example/time/team/${workerId}?timeoff=${timeOffId}`,
      data: {
        app: "time",
        path: `/team/${workerId}?timeoff=${timeOffId}`,
        timeOffId,
      },
    });
  });

  it("says that the Leave starts soon, in the reminder before it does", async () => {
    const [told] = await remind({ reminder: "before_start" });

    expect(told!.body).toBe(
      "Mia Novak’s request for Annual leave, 3–7 March (5 days), still needs a decision, and starts soon.",
    );
  });

  it("words a reminder it doesn't know as the usual one, and a Worker with no name as A Worker", async () => {
    const [told] = await remind({ reminder: "last_chance", workerName: " " });

    expect(told!.body).toBe(
      "A Worker’s request for Annual leave, 3–7 March (5 days), still needs a decision.",
    );
  });

  it("leaves out the HR team where the step doesn't name it", async () => {
    const told = await remind({
      approval: { waitsFor: ["workforce_manager"], passedBy: [] },
    });

    expect(told.map(({ to }) => to)).toEqual([
      "wes@example.com",
      "olga@example.com",
    ]);
  });

  it("leaves out the Worker and those who passed a step, and tells nobody twice", async () => {
    const told = await remind(
      {
        approval: {
          waitsFor: ["workforce_manager", "hr_manager"],
          passedBy: [
            { id: "auth0|wes", name: "Wes", email: "Wes@Example.com" },
          ],
        },
      },
      {
        ...holders,
        [`can_approve_as_workforce_manager worker:${workerId}`]: [
          "wes@example.com",
          "mia@example.com",
          "olga@example.com",
        ],
        [`can_approve_as_hr_manager worker:${workerId}`]: ["Olga@example.com"],
      },
    );

    expect(told.map(({ to }) => to)).toEqual(["olga@example.com"]);
  });

  it("reminds every Administrator but the Worker, saying so, when nobody may pass the step", async () => {
    const told = await remind(
      { approval: { waitsFor: ["hr_manager"], passedBy: [] } },
      {
        ...holders,
        [`can_approve_as_hr_manager worker:${workerId}`]: ["mia@example.com"],
      },
    );

    expect(told).toMatchObject([
      {
        name: "time-requests",
        to: "alice@example.com",
        body: "Mia Novak’s request for Annual leave, 3–7 March (5 days), still needs a decision. Nobody else can decide it.",
      },
    ]);
  });

  it("reminds an Administrator who overrode an earlier step, as they may override this one too", async () => {
    const told = await remind(
      {
        approval: {
          waitsFor: ["hr_manager"],
          passedBy: [
            { id: "auth0|alice", name: "Alice", email: "Alice@Example.com" },
          ],
        },
      },
      { ...holders, [`can_approve_as_hr_manager worker:${workerId}`]: [] },
    );

    expect(told.map(({ to }) => to)).toEqual(["alice@example.com"]);
  });

  it("doesn't say that nobody else can decide it when the step names a kind it doesn't know", async () => {
    const told = await remind({
      approval: { waitsFor: ["line_manager"], passedBy: [] },
    });

    expect(told).toMatchObject([
      {
        to: "alice@example.com",
        body: "Mia Novak’s request for Annual leave, 3–7 March (5 days), still needs a decision.",
      },
    ]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(awaitingApproval())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

const workflowEventId = "01KH0000000000000000000AC1";
const acmeId = "01KH00000000000000000000C1";
const ana = { id: "auth0|ana", name: "Ana Silva", email: "ana@example.com" };

/** Time's Event that `by` changed how Leave is approved for Acme. */
function approvalWorkflowChanged({
  by = ana,
  workflow = "own",
}: { by?: Author; workflow?: "own" | "default" } = {}) {
  return envelope("Approval workflow changed", "poc.time", {
    id: workflowEventId,
    by,
    accountId: acmeId,
    accountName: "Acme",
    workflow,
    path: `/approvals/${acmeId}`,
  });
}

describe("InboxSubscriber, on Time's Approval workflow changed (ADR 0126)", () => {
  const acme = fga({ [`owner account:${acmeId}`]: ["Olga@example.com"] });

  it("tells the Account Owner, by account-changed, opening Approvals in Time", async () => {
    const fake = fakeNovu(novu);

    expect(await handler({ users: acme })(approvalWorkflowChanged())).toEqual(
      acknowledged,
    );

    expect(fake.triggers).toEqual([
      {
        name: "account-changed",
        to: { subscriberId: "olga@example.com", email: "olga@example.com" },
        transactionId: `${workflowEventId}:olga@example.com`,
        payload: {
          subject: "Leave approval",
          body: "Ana Silva changed how Leave is approved for Acme.",
          url: `https://platform.example/time/approvals/${acmeId}`,
          data: {
            app: "time",
            path: `/approvals/${acmeId}`,
            kind: "changed",
            recordId: acmeId,
          },
        },
      },
    ]);
  });

  it("says when it went back to the default", async () => {
    const fake = fakeNovu(novu);

    await handler({ users: acme })(
      approvalWorkflowChanged({ workflow: "default" }),
    );

    expect(fake.triggers).toMatchObject([
      {
        payload: {
          body: "Ana Silva changed how Leave is approved for Acme. It’s back to the default.",
        },
      },
    ]);
  });

  it("tells nobody of the Owner's own change", async () => {
    const fake = fakeNovu(novu);
    const olga = {
      id: "auth0|olga",
      name: "Olga Berg",
      email: "olga@example.com",
    };

    expect(
      await handler({ users: acme })(approvalWorkflowChanged({ by: olga })),
    ).toEqual(acknowledged);
    expect(fake.triggers).toEqual([]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(approvalWorkflowChanged())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

const missingEventId = "01KH0000000000000000000EM1";

/** Time's reminder that Mia's 11 and 12 June 2026 are Missing (ADR 0079). */
function timesheetMissing() {
  return envelope("Timesheet missing", "poc.time", {
    id: missingEventId,
    by: system,
    workerId,
    dates: ["2026-06-11", "2026-06-12"],
  });
}

describe("InboxSubscriber, on Time's Timesheet missing (ADR 0079)", () => {
  it("tells the Worker alone, by time-off, of the days Missing, opening their week in My timesheet", async () => {
    const fake = fakeNovu(novu);
    const { users, asked } = miasTeamAsked();

    expect(await handler({ users })(timesheetMissing())).toEqual(acknowledged);

    expect(fake.triggers).toEqual([
      {
        name: "time-off",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${missingEventId}:mia@example.com`,
        payload: {
          subject: "Your timesheet",
          body: "Your timesheet has nothing recorded for 11 June and 12 June.",
          url: "https://platform.example/time/my-timesheet?week=2026-06-08",
          data: {
            app: "time",
            path: "/my-timesheet?week=2026-06-08",
            dates: ["2026-06-11", "2026-06-12"],
          },
        },
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(timesheetMissing())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

const patternEventId = "01KH0000000000000000000EP1";
const patternId = "01KH00000000000000000000P1";

/** Tom, Mia's Approver, changing her Working pattern from 1 March 2027. */
function workingPatternChanged(
  by = {
    id: "auth0|tom",
    name: "Tom Reed",
    email: "tom@example.com",
  },
) {
  const workingPattern = {
    id: patternId,
    workerId,
    from: "2027-03-01",
    weeks: 1,
    minutes: [450, 450, 450, 450, 0, 0, 0],
  };
  return envelope("Working pattern changed", "poc.time", {
    id: patternEventId,
    by,
    workingPattern,
    before: { minutes: [480, 480, 480, 480, 480, 0, 0] },
    recounted: 3,
  });
}

describe("InboxSubscriber, on Time's Working pattern Events", () => {
  it("tells the Worker alone, by time-off, who changed their pattern and what it Recounted, opening My time off", async () => {
    const fake = fakeNovu(novu);
    const { users, asked } = miasTeamAsked();

    expect(await handler({ users })(workingPatternChanged())).toEqual(
      acknowledged,
    );

    expect(fake.triggers).toEqual([
      {
        name: "time-off",
        to: { subscriberId: "mia@example.com", email: "mia@example.com" },
        transactionId: `${patternEventId}:mia@example.com`,
        payload: {
          subject: "Your Working pattern",
          body: "Tom Reed changed your Working pattern from 1 March 2027. 3 of your Time off were Recounted.",
          url: "https://platform.example/time/my-time-off",
          data: {
            app: "time",
            path: "/my-time-off",
            workingPatternId: patternId,
          },
        },
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it("tells nobody of System's, asking FGA nothing", async () => {
    const fake = fakeNovu(novu);
    const { users, asked } = miasTeamAsked();

    expect(await handler({ users })(workingPatternChanged(system))).toEqual(
      acknowledged,
    );

    expect(fake.triggers).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("fails the Event, for SQS to retry, when FGA doesn't answer", async () => {
    fakeNovu(novu);
    const down: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("FGA is down")),
    };

    await expect(
      failed(handler({ users: down })(workingPatternChanged())),
    ).rejects.toThrow(FgaUnavailable);
  });
});

describe("InboxSubscriber, when Novu fails", () => {
  const ownerChange = () =>
    accountEvent("changed", { before: { ownerEmail: "bob@example.com" } });

  it.each([429, 400, 401, 404, 500])("throws on a %i", async (status) => {
    const fake = fakeNovu(novu);
    fake.refuseNext(status, "POST", "/v1/events/trigger");

    await expect(failed(handler()(accountEvent("archived")))).rejects.toThrow(
      String(status),
    );
  });

  it("throws on a network failure", async () => {
    const fake = fakeNovu(novu);
    fake.breakNext("POST", "/v1/events/trigger");

    await expect(failed(handler()(accountEvent("archived")))).rejects.toThrow(
      "fetch failed",
    );
  });

  it("throws when Novu accepts a trigger but doesn't process it", async () => {
    const fake = fakeNovu(novu);
    fake.triggerStatus = "trigger_not_active";

    await expect(failed(handler()(accountEvent("archived")))).rejects.toThrow(
      "trigger_not_active",
    );
  });

  it("tries each trigger once, leaving retries to Lambda", async () => {
    const fake = fakeNovu(novu);
    fake.refuseNext(429, "POST", "/v1/events/trigger");

    await expect(failed(handler()(accountEvent("archived")))).rejects.toThrow();

    expect(fake.requests).toEqual(["POST /v1/events/trigger"]);
  });

  it("throws on the second recipient's failure after telling the first, and a retry tells the first again under the same transactionId", async () => {
    const fake = fakeNovu(novu);
    const subscriber = handler();
    fake.refuseNext(429, "POST", "/v1/events/trigger", { after: 1 });

    await expect(failed(subscriber(ownerChange()))).rejects.toThrow("429");
    expect(fake.triggers.map(({ transactionId }) => transactionId)).toEqual([
      `${accountEventId}:owner@example.com`,
    ]);

    await subscriber(ownerChange());
    expect(fake.triggers.map(({ transactionId }) => transactionId)).toEqual([
      `${accountEventId}:owner@example.com`,
      `${accountEventId}:owner@example.com`,
      `${accountEventId}:bob@example.com`,
    ]);
  });
});

const emailChangeId = "01KH00000000000000000000C1";

/** Settings' `Email changed`, Jane moving from her old email to her new. */
function emailChanged(detail: Record<string, unknown> = {}) {
  return envelope("Email changed", "poc.settings", {
    id: emailChangeId,
    userId: "auth0|jane",
    from: "old@example.com",
    to: "new@example.com",
    at: "2026-12-08T10:00:00.000Z",
    ...detail,
  });
}

/** The fake, set up as a stage's Novu is, with every workflow. */
async function setUpFake() {
  const fake = fakeNovu(novu);
  await setUpNovu({
    ...novu,
    email: {
      provider: "smtp",
      host: "mailpit",
      port: 1025,
      from: "notifications@poc.localhost",
      senderName: "Pock",
    },
  });
  fake.requests.length = 0;
  return fake;
}

describe("InboxSubscriber, on Settings' Email changed (ADR 0031)", () => {
  it("creates the subscriber for the new email", async () => {
    const fake = await setUpFake();

    await handler()(emailChanged());

    expect(fake.subscribers.has("new@example.com")).toBe(true);
  });

  it("gives the new subscriber the old one's global and per-workflow Notification preferences", async () => {
    const fake = await setUpFake();
    fake.choose("old@example.com", { in_app: false });
    fake.choose(
      "old@example.com",
      { in_app: true, email: true },
      "worker-changed",
    );
    fake.choose("old@example.com", { email: true }, "holidays-sync-finished");
    const old = fake.preferencesOf("old@example.com");

    await handler()(emailChanged());

    expect(fake.preferencesOf("new@example.com")).toEqual(old);
    expect(
      fake
        .preferencesOf("new@example.com")
        ?.workflows.map(({ workflow, channels }) => [
          workflow.identifier,
          channels,
        ]),
    ).toEqual([
      ["holidays-sync-finished", { in_app: false, email: true }],
      ["worker-changed", { in_app: true, email: true }],
      ["account-changed", { in_app: false, email: false }],
      ["time-off", { in_app: false, email: false }],
      ["time-requests", { in_app: false, email: false }],
      ["files-changed", { in_app: false, email: true }],
      ["entities-changed", { in_app: false, email: false }],
    ]);
  });

  // Novu shows a global Channel nobody chose as on, and a global Channel
  // chosen on overrides every workflow's default, a workflow added later's
  // too: copying it would turn Email on for that workflow.
  it("chooses no global Channel the old subscriber has on, so a workflow added later keeps its own default", async () => {
    const fake = await setUpFake();
    fake.choose("old@example.com", { email: true }, "worker-changed");

    await handler()(emailChanged());
    fake.workflows.push({
      workflowId: "later-changed",
      name: "Later changed",
      preferences: {
        user: {
          all: { enabled: true, readOnly: false },
          channels: { in_app: { enabled: true }, email: { enabled: false } },
        },
      },
      steps: [{ type: "in_app" }, { type: "email" }],
    });

    expect(fake.preferencesOf("new@example.com")).toEqual(
      fake.preferencesOf("old@example.com"),
    );
  });

  it("replaces what the new subscriber had chosen with the old one's preferences", async () => {
    const fake = await setUpFake();
    fake.choose("new@example.com", { in_app: false }, "account-changed");
    fake.choose("old@example.com", { email: true }, "worker-changed");

    await handler()(emailChanged());

    expect(fake.preferencesOf("new@example.com")).toEqual(
      fake.preferencesOf("old@example.com"),
    );
  });

  it("tells the old email by email-changed, what changed and when, under the Email change's id", async () => {
    const fake = await setUpFake();

    await handler()(emailChanged());

    expect(fake.triggers).toEqual([
      {
        name: "email-changed",
        to: { subscriberId: "old@example.com", email: "old@example.com" },
        transactionId: emailChangeId,
        payload: {
          from: "old@example.com",
          to: "new@example.com",
          when: "8 December 2026 at 10:00 UTC",
        },
      },
    ]);
  });

  // A stage that doesn't send email yet (infra/novu.ts' `emailStages`) has
  // nothing to send the old email with: Novu's email step would fail.
  it("moves the subscriber but sends no email-changed on a stage that doesn't send email", async () => {
    const fake = await setUpFake();
    fake.choose("old@example.com", { in_app: false }, "worker-changed");

    await handler({ sendsEmail: false })(emailChanged());

    expect(fake.preferencesOf("new@example.com")).toEqual(
      fake.preferencesOf("old@example.com"),
    );
    expect(fake.triggers).toEqual([]);
  });

  it("keys both subscribers by email trimmed and lowercased", async () => {
    const fake = await setUpFake();

    await handler()(
      emailChanged({ from: " Old@Example.com", to: "NEW@example.com " }),
    );

    expect(fake.subscribers.has("new@example.com")).toBe(true);
    expect(fake.triggers.map(({ to }) => to)).toEqual([
      { subscriberId: "old@example.com", email: "old@example.com" },
    ]);
  });

  it("leaves the old subscriber, and its Notifications, where they are", async () => {
    const fake = await setUpFake();
    fake.choose("old@example.com", { email: true }, "worker-changed");

    await handler()(emailChanged());

    expect(fake.subscribers.has("old@example.com")).toBe(true);
    expect(fake.requests.filter((r) => r.startsWith("DELETE"))).toEqual([]);
  });

  it("repeats every step harmlessly on a retry, the email under the same transactionId", async () => {
    const fake = await setUpFake();
    fake.choose("old@example.com", { in_app: false }, "account-changed");
    const subscriber = handler();

    await subscriber(emailChanged());
    const once = fake.preferencesOf("new@example.com");
    await subscriber(emailChanged());

    expect(fake.preferencesOf("new@example.com")).toEqual(once);
    expect(fake.triggers.map(({ transactionId }) => transactionId)).toEqual([
      emailChangeId,
      emailChangeId,
    ]);
  });

  it.each([
    ["POST", "/v2/subscribers"],
    ["GET", "/v2/subscribers/old%40example.com/preferences"],
    ["PATCH", "/v2/subscribers/new%40example.com/preferences"],
    ["POST", "/v1/events/trigger"],
  ])(
    "throws when Novu refuses %s %s, and a retry then finishes the move",
    async (method, path) => {
      const fake = await setUpFake();
      fake.choose("old@example.com", { in_app: false });
      fake.choose("old@example.com", { email: true }, "worker-changed");
      fake.refuseNext(429, method, path);
      const subscriber = handler();

      await expect(failed(subscriber(emailChanged()))).rejects.toThrow("429");
      await subscriber(emailChanged());

      expect(fake.preferencesOf("new@example.com")).toEqual(
        fake.preferencesOf("old@example.com"),
      );
      expect(fake.triggers.at(-1)).toMatchObject({
        name: "email-changed",
        transactionId: emailChangeId,
      });
    },
  );

  it("throws on a network failure", async () => {
    const fake = await setUpFake();
    fake.breakNext("POST", "/v2/subscribers");

    await expect(failed(handler()(emailChanged()))).rejects.toThrow(
      "fetch failed",
    );
    expect(fake.triggers).toEqual([]);
  });

  it("throws when Novu accepts the email but doesn't process it", async () => {
    const fake = await setUpFake();
    fake.triggerStatus = "trigger_not_active";

    await expect(failed(handler()(emailChanged()))).rejects.toThrow(
      "trigger_not_active",
    );
  });

  it("leaves the new subscriber on the defaults when the old email has no subscriber", async () => {
    const fake = await setUpFake();

    await handler()(emailChanged());

    expect(
      fake
        .preferencesOf("new@example.com")
        ?.workflows.map(({ workflow, channels }) => [
          workflow.identifier,
          channels,
        ]),
    ).toEqual([
      ["holidays-sync-finished", { in_app: true, email: false }],
      ["worker-changed", { in_app: true, email: false }],
      ["account-changed", { in_app: true, email: false }],
      ["time-off", { in_app: true, email: false }],
      ["time-requests", { in_app: true, email: false }],
      ["files-changed", { in_app: true, email: true }],
      ["entities-changed", { in_app: true, email: false }],
    ]);
  });
});
