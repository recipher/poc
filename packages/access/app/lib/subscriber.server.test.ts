// @vitest-environment node
import {
  maintenanceReader,
  type MaintenanceSwitch,
  writerPaused,
} from "@poc/auth/maintenance";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeAuth0Tenant } from "../../testing/auth0";
import { type FakeFgaStore, fakeFgaStore } from "../../testing/fga";
import { accessSubscriberHandler } from "./subscriber.server";

const link = {
  domain: "tenant.example",
  clientId: "access-management",
  clientSecret: "secret",
};

/** What EventBridge hands `AccessSubscriber`, around Settings' `Email changed`. */
function emailChanged(from: string, to: string) {
  return {
    version: "0",
    id: "3d1f0f4e-8a52-4c1b-9d8e-2b7c6a5f4e31",
    "detail-type": "Email changed",
    source: "poc.settings",
    account: "123456789012",
    time: "2026-12-08T10:00:01Z",
    region: "eu-west-2",
    resources: [],
    detail: {
      id: "01KH0000000000000000000EC1",
      userId: "auth0|priya",
      from,
      to,
      at: "2026-12-08T10:00:00.000Z",
    },
  };
}

/** What EventBridge hands `AccessSubscriber`, around Worker's `Worker added`. */
const workerAdded = {
  version: "0",
  id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
  "detail-type": "Worker added",
  source: "poc.worker",
  account: "123456789012",
  time: "2026-12-05T10:00:01Z",
  region: "eu-west-2",
  resources: [],
  detail: {
    id: "01KH0000000000000000000EW1",
    by: { id: "auth0|bob", name: "Bob", email: "bob@example.com" },
    worker: {
      id: "01KH00000000000000000000W1",
      name: "Mia Novak",
      role: "Painter",
      location: "York",
      status: "Active",
      email: "mianovak@recipher.co.uk",
      country: "GB",
      startDate: "2026-02-02",
      accountId: null,
      archived: false,
      version: 1,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: { id: "auth0|bob", name: "Bob", email: "bob@example.com" },
    },
  },
};

/**
 * What SQS hands `AccessSubscriber`: a batch of records from its queue,
 * each carrying one of `events`, as EventBridge put it there.
 */
function batch(...events: object[]) {
  return {
    Records: events.map((event, index) => ({
      messageId: `message-${index + 1}`,
      body: JSON.stringify(event),
    })),
  };
}

const administrator = (email: string) => ({
  user: `user:${email}`,
  relation: "administrator",
  object: "platform:poc",
});

/** An owner tuple, which isn't Access's to move. */
const owner = {
  user: "user:priya@old.test",
  relation: "owner",
  object: "worker:01KH00000000000000000000W1",
};

/**
 * `AccessSubscriber`'s handler, on the dev tenant, writing to `fga`, with
 * the Maintenance switch holding `maintenance`, or nothing.
 */
function handler(fga: FakeFgaStore, maintenance?: MaintenanceSwitch) {
  return accessSubscriberHandler({
    management: () => link,
    tenant: () => ({ kind: "dev", defaultPassword: "Default-Passw0rd!" }),
    fga: () => fga.clients,
    paused: writerPaused(
      "access",
      maintenanceReader({
        fetch: async () => JSON.stringify(maintenance ?? {}),
      }),
    ),
    sqs: sqs as never,
    queueUrl: "https://sqs.eu-west-2.amazonaws.com/123456789012/AccessEvents",
  });
}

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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AccessSubscriber, on Email changed", () => {
  it("moves an Administrator to their new email", async () => {
    const fga = fakeFgaStore([administrator("priya@old.test"), owner]);

    await handler(fga)(batch(emailChanged("priya@old.test", "priya@new.test")));

    expect(fga.tuples).toEqual([owner, administrator("priya@new.test")]);
  });

  it("changes nothing when the Event is replayed", async () => {
    const fga = fakeFgaStore([administrator("priya@old.test")]);
    const receive = handler(fga);

    await receive(batch(emailChanged("priya@old.test", "priya@new.test")));
    const writes = fga.writes.length;
    await receive(batch(emailChanged("priya@old.test", "priya@new.test")));

    expect(fga.tuples).toEqual([administrator("priya@new.test")]);
    expect(fga.writes).toHaveLength(writes);
  });

  it("leaves an email that isn't an Administrator's alone", async () => {
    const fga = fakeFgaStore([administrator("ada@example.com"), owner]);

    await handler(fga)(batch(emailChanged("priya@old.test", "priya@new.test")));

    expect(fga.tuples).toEqual([administrator("ada@example.com"), owner]);
    expect(fga.writes).toEqual([]);
  });

  it("asks FGA at higher consistency whether the old email is an Administrator", async () => {
    const fga = fakeFgaStore([administrator("priya@old.test")]);

    await handler(fga)(batch(emailChanged("priya@old.test", "priya@new.test")));

    expect(fga.reads).toEqual([
      {
        tuple: administrator("priya@old.test"),
        consistency: "HIGHER_CONSISTENCY",
      },
    ]);
  });

  it("asks nothing of Auth0", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const fga = fakeFgaStore([administrator("priya@old.test")]);

    await handler(fga)(batch(emailChanged("priya@old.test", "priya@new.test")));

    expect(tenant.requests).toEqual([]);
  });

  it("reports the Event as failed when FGA refuses the write, so it's retried", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fga = fakeFgaStore([administrator("priya@old.test")]);
    fga.refuse = true;

    await expect(
      handler(fga)(batch(emailChanged("priya@old.test", "priya@new.test"))),
    ).resolves.toEqual({
      batchItemFailures: [{ itemIdentifier: "message-1" }],
    });
  });

  it("still makes the rest of the batch's Owners Users when FGA refuses the write", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const fga = fakeFgaStore([administrator("priya@old.test")]);
    fga.refuse = true;

    await expect(
      handler(fga)(
        batch(emailChanged("priya@old.test", "priya@new.test"), workerAdded),
      ),
    ).resolves.toEqual({
      batchItemFailures: [{ itemIdentifier: "message-1" }],
    });

    expect(tenant.users.map(({ email }) => email)).toEqual([
      "mianovak@recipher.co.uk",
    ]);
  });
});

describe("AccessSubscriber, on a Worker's Event", () => {
  it("still makes its Owner a User, and touches no tuple", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const fga = fakeFgaStore([administrator("priya@old.test")]);

    await handler(fga)(batch(workerAdded));

    expect(tenant.users.map(({ email }) => email)).toEqual([
      "mianovak@recipher.co.uk",
    ]);
    expect(fga.reads).toEqual([]);
    expect(fga.writes).toEqual([]);
  });
});

describe("AccessSubscriber under Maintenance", () => {
  const since = "2026-12-10T09:00:00Z";

  it.each([
    ["Access", { apps: { access: { since } } }],
    ["the suite", { suite: { since } }],
  ])(
    "hands the whole batch back, writing nothing, while %s is under Maintenance",
    async (_, maintenance) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const tenant = fakeAuth0Tenant({ domain: link.domain });
      const fga = fakeFgaStore([administrator("priya@old.test")]);

      await expect(
        handler(
          fga,
          maintenance,
        )(batch(emailChanged("priya@old.test", "priya@new.test"), workerAdded)),
      ).resolves.toEqual({ batchItemFailures: [] });

      expect(tenant.requests).toEqual([]);
      expect(sqs.sent.slice(-2)).toMatchObject([
        { DelaySeconds: 900 },
        { DelaySeconds: 900 },
      ]);
      expect(fga.reads).toEqual([]);
      expect(fga.writes).toEqual([]);
    },
  );

  it("takes the batch while only another App is under Maintenance", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain });
    const fga = fakeFgaStore([]);

    await expect(
      handler(fga, { apps: { worker: { since } } })(batch(workerAdded)),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(tenant.users.map(({ email }) => email)).toEqual([
      "mianovak@recipher.co.uk",
    ]);
  });
});
