import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql, type Kysely } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import type { BusEvent } from "../index.ts";
import {
  addToOutbox,
  bufferedHandler,
  eventHandler,
  type ReceivedEvent,
  subscriberHandler,
} from "./index.ts";

const db = await testDb<FixtureDatabase>();
const {
  rows: [{ database }],
} = await sql<{
  database: string;
}>`select current_database() as database`.execute(db);
const connection = () => appConnection("events", database);

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const account = {
  id: "01KH00000000000000000000A1",
  name: "Acme Construction",
  owner: "Priya Shah",
  country: "GB",
  plan: "Team",
  status: "Active",
  customerSince: "2021-03-14",
  seats: 3,
  archived: false,
  version: 4,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

/** What EventBridge hands a subscriber's Lambda. */
function envelope(detailType: string, detail: unknown, source = "poc.account") {
  return {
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
}

/**
 * What SQS hands a buffered subscriber's Lambda: a batch of records, each
 * carrying the EventBridge Event its queue's rule put there.
 */
function batch(...envelopes: { id: string }[]) {
  return {
    Records: envelopes.map((each, index) => ({
      messageId: `message-${index + 1}`,
      receiptHandle: `receipt-${index + 1}`,
      body: JSON.stringify(each),
      attributes: {},
      messageAttributes: {},
      md5OfBody: "",
      eventSource: "aws:sqs",
      eventSourceARN: "arn:aws:sqs:eu-west-2:123456789012:WorkerEvents",
      awsRegion: "eu-west-2",
    })),
  };
}

/**
 * The Maintenance switch, as a buffered handler reads it, with each of
 * `slugs` under Maintenance (the reader resolves the suite's entry into
 * every App's).
 */
function under(...slugs: string[]) {
  return {
    app: async (slug: string) =>
      slugs.includes(slug) ? { since: "2026-12-10T09:00:00Z" } : undefined,
  };
}

/** A handler's App, with nothing under Maintenance. */
const open = { app: "worker", maintenance: under() };

/** A buffered handler's answer when every record in the batch succeeded. */
const acknowledged = { batchItemFailures: [] };

/** A buffered handler's answer when the batch's one record failed. */
const failed = { batchItemFailures: [{ itemIdentifier: "message-1" }] };

/** Holidays' `Sync finished`, which only the Inbox hears. */
const syncFinished = {
  id: "01KH00000000000000000000S1",
  by,
  year: 2027,
  outcome: "finished",
  counts: { added: 312, updated: 45, dropped: 12, kept: 8 },
  countries: { done: 249, failed: 0, total: 249 },
};

/** Settings' `Email changed`, for Worker and Account to move their Owners. */
const emailChanged = {
  id: "01KH00000000000000000000C1",
  userId: "auth0|priya",
  from: "priya@old.test",
  to: "priya@new.test",
  at: "2026-12-08T10:00:00.000Z",
};

/** Account's `Email change requested`, for Settings to start the change. */
const emailChangeRequested = {
  id: "01KH00000000000000000000R1",
  record: { kind: "account", id: "01KH00000000000000000000A1" },
  oldEmail: "priya@old.test",
  newEmail: "priya@new.test",
  by,
};

/** A `receive` that records what it's given, and the database it's given. */
function recording() {
  const received: { db: Kysely<FixtureDatabase>; event: ReceivedEvent }[] = [];
  return {
    received,
    receive: async (db: Kysely<FixtureDatabase>, event: ReceivedEvent) => {
      received.push({ db, event });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a subscriber's handler", () => {
  it("hands receive the Event in the envelope, without fields it doesn't know", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await handler(
      batch(
        envelope("Account changed", {
          id: "01KH00000000000000000000E1",
          by,
          account: { ...account, mood: "sunny" },
          extra: true,
        }),
      ),
    );

    expect(received.map(({ event }) => event)).toEqual([
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: { id: "01KH00000000000000000000E1", by, account },
      },
    ]);
  });

  it("gives receive a database it can write to as the App", async () => {
    const handler = subscriberHandler<FixtureDatabase>({
      ...open,
      connection,
      receive: async (db, event) => {
        if (event.source !== "poc.settings") await addToOutbox(db, event);
      },
    });

    await handler(
      batch(
        envelope("Account added", {
          id: "01KH00000000000000000000E2",
          by,
          account,
        }),
      ),
    );

    expect(
      await db.selectFrom("outbox").select(["id", "detailType"]).execute(),
    ).toEqual([
      { id: "01KH00000000000000000000E2", detailType: "Account added" },
    ]);
  });

  it("keeps one database for every Event the container handles", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = { id: "01KH00000000000000000000E3", by, account };

    await handler(batch(envelope("Account added", detail)));
    await handler(batch(envelope("Account archived", detail)));

    expect(received).toHaveLength(2);
    expect(received[1].db).toBe(received[0].db);
  });

  it("logs and acknowledges a detail-type it doesn't know", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await expect(
      handler(batch(envelope("Account merged", { anything: "at all" }))),
    ).resolves.toEqual(acknowledged);

    expect(received).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Account merged"));
  });

  it("acknowledges Holidays' Sync finished without receiving it, since no Copy is kept of a Sync", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await expect(
      handler(batch(envelope("Sync finished", syncFinished, "poc.holidays"))),
    ).resolves.toEqual(acknowledged);

    expect(received).toEqual([]);
  });

  it("hands receive Account announced, for an App's Copy of Accounts", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = { id: "01KH00000000000000000000N1", by, account };

    await handler(batch(envelope("Account announced", detail)));

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.account", detailType: "Account announced", detail },
    ]);
  });

  it("hands receive Entities' Legal Entity Events, for Account's Copy", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = {
      id: "01KH00000000000000000000N3",
      by,
      legalEntity: {
        id: "01KH00000000000000000000E1",
        legalName: "Acme Construction Ltd",
        country: "GB",
        registrationNumber: "01234567",
        accountId: account.id,
        archived: false,
        version: 1,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    };

    await handler(
      batch(envelope("Legal Entity added", detail, "poc.entities")),
    );

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.entities", detailType: "Legal Entity added", detail },
    ]);
  });

  it.each([
    [
      "Worker note added",
      "poc.worker",
      { worker: "01KH00000000000000000000W1" },
    ],
    ["Account note added", "poc.account", { account: account.id }],
  ])(
    "acknowledges %s without receiving it, since no Copy is kept of a Note",
    async (detailType, source, record) => {
      const log = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { received, receive } = recording();
      const handler = subscriberHandler({ ...open, connection, receive });

      await expect(
        handler(
          batch(
            envelope(
              detailType,
              { id: "01KH00000000000000000000N1", by, ...record },
              source,
            ),
          ),
        ),
      ).resolves.toEqual(acknowledged);

      expect(received).toEqual([]);
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining("no Copy is kept of it"),
      );
    },
  );

  it("hands receive Settings' Email changed, for the App to move what it keys by email", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await handler(
      batch(
        envelope(
          "Email changed",
          { ...emailChanged, from: " Priya@Old.test" },
          "poc.settings",
        ),
      ),
    );

    expect(received.map(({ event }) => event)).toEqual([
      {
        source: "poc.settings",
        detailType: "Email changed",
        detail: emailChanged,
      },
    ]);
  });

  it("acknowledges Email change requested without receiving it, since it's Settings' alone", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await handler(
      batch(envelope("Email change requested", emailChangeRequested)),
    );

    expect(received).toEqual([]);
  });

  it("acknowledges Settings' Email change refused without receiving it, since only the Inbox tells anyone of it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await handler(
      batch(
        envelope(
          "Email change refused",
          { ...emailChangeRequested, reason: "inUse" },
          "poc.settings",
        ),
      ),
    );

    expect(received).toEqual([]);
  });

  it("reports a known detail-type whose detail doesn't validate as failed, so it's retried", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await expect(
      handler(
        batch(
          envelope("Account changed", {
            id: "01KH00000000000000000000E4",
            by,
            account: { ...account, version: "four" },
          }),
        ),
      ),
    ).resolves.toEqual(failed);

    expect(received).toEqual([]);
  });

  it("reports a known detail-type from the wrong source as failed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await expect(
      handler(
        batch(
          envelope(
            "Account changed",
            { id: "01KH00000000000000000000E5", by, account },
            "poc.worker",
          ),
        ),
      ),
    ).resolves.toEqual(failed);

    expect(received).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        message: expect.stringMatching(/poc\.worker/),
      }),
    );
  });
});

describe("a database-less subscriber's handler", () => {
  /** A `receive` that records the Events it's given. */
  function receiving() {
    const received: BusEvent[] = [];
    return {
      received,
      receive: async (event: BusEvent) => {
        received.push(event);
      },
    };
  }

  it("hands receive the Event in the envelope, without fields it doesn't know", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await handler(
      envelope("Account changed", {
        id: "01KH00000000000000000000E6",
        by,
        account: { ...account, mood: "sunny" },
        extra: true,
      }),
    );

    expect(received).toEqual([
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: { id: "01KH00000000000000000000E6", by, account },
      },
    ]);
  });

  it("hands receive a Worker note added, with the Note's text never kept", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });
    const note = {
      id: "01KH00000000000000000000N2",
      by,
      worker: "01KH00000000000000000000W1",
    };

    await handler(
      envelope("Worker note added", { ...note, text: "Secret" }, "poc.worker"),
    );

    expect(received).toEqual([
      { source: "poc.worker", detailType: "Worker note added", detail: note },
    ]);
  });

  it("hands receive Holidays' Sync finished, from poc.holidays", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await handler(envelope("Sync finished", syncFinished, "poc.holidays"));

    expect(received).toEqual([
      {
        source: "poc.holidays",
        detailType: "Sync finished",
        detail: syncFinished,
      },
    ]);
  });

  it("throws on a Sync finished from a source other than poc.holidays", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await expect(
      handler(envelope("Sync finished", syncFinished, "poc.account")),
    ).rejects.toThrow(/poc\.account/);

    expect(received).toEqual([]);
  });

  it.each(["poc.worker", "poc.account"])(
    "hands receive an Email change requested from %s, with that source",
    async (source) => {
      const { received, receive } = receiving();
      const handler = eventHandler({ receive });

      await handler(
        envelope("Email change requested", emailChangeRequested, source),
      );

      expect(received).toEqual([
        {
          source,
          detailType: "Email change requested",
          detail: emailChangeRequested,
        },
      ]);
    },
  );

  it("throws on an Email change requested from a source other than Worker's or Account's", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await expect(
      handler(
        envelope(
          "Email change requested",
          emailChangeRequested,
          "poc.settings",
        ),
      ),
    ).rejects.toThrow(/poc\.settings/);

    expect(received).toEqual([]);
  });

  it("logs and acknowledges a detail-type it doesn't know", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await expect(
      handler(envelope("Account merged", { anything: "at all" })),
    ).resolves.toBeUndefined();

    expect(received).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Account merged"));
  });

  it("throws on a known detail-type whose detail doesn't validate, so it's retried", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await expect(
      handler(
        envelope("Account changed", {
          id: "01KH00000000000000000000E7",
          by,
          account: { ...account, version: "four" },
        }),
      ),
    ).rejects.toThrow();

    expect(received).toEqual([]);
  });

  it("throws on a known detail-type from the wrong source", async () => {
    const { received, receive } = receiving();
    const handler = eventHandler({ receive });

    await expect(
      handler(
        envelope(
          "Account changed",
          { id: "01KH00000000000000000000E8", by, account },
          "poc.worker",
        ),
      ),
    ).rejects.toThrow(/poc\.worker/);

    expect(received).toEqual([]);
  });

  it("throws what receive throws, so the Event is retried", async () => {
    const handler = eventHandler({
      receive: async () => {
        throw new Error("Auth0 is down");
      },
    });

    await expect(
      handler(
        envelope("Account added", {
          id: "01KH00000000000000000000E9",
          by,
          account,
        }),
      ),
    ).rejects.toThrow("Auth0 is down");
  });
});

describe("a buffered subscriber's handler", () => {
  it("hands each record's Event to the handler, in order, and reports no failures", async () => {
    const handled: string[] = [];
    const handler = bufferedHandler(async (each) => {
      handled.push(each["detail-type"]);
    }, open);

    const response = await handler(
      batch(
        envelope("Account added", { id: "01KH00000000000000000000B1" }),
        envelope("Account changed", { id: "01KH00000000000000000000B2" }),
      ),
    );

    expect(handled).toEqual(["Account added", "Account changed"]);
    expect(response).toEqual({ batchItemFailures: [] });
  });

  it("reports a failing Event as a batch item failure, and still handles the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handled: string[] = [];
    const handler = bufferedHandler(async (each) => {
      if (each["detail-type"] === "Account changed") {
        throw new Error("Auth0 is down");
      }
      handled.push(each["detail-type"]);
    }, open);

    const response = await handler(
      batch(
        envelope("Account added", { id: "01KH00000000000000000000B1" }),
        envelope("Account changed", { id: "01KH00000000000000000000B2" }),
        envelope("Account archived", { id: "01KH00000000000000000000B3" }),
      ),
    );

    expect(handled).toEqual(["Account added", "Account archived"]);
    expect(response).toEqual({
      batchItemFailures: [{ itemIdentifier: "message-2" }],
    });
  });

  it("logs why an Event failed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = bufferedHandler(async () => {
      throw new Error("Auth0 is down");
    }, open);

    await handler(
      batch(envelope("Account added", { id: "01KH00000000000000000000B1" })),
    );

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("Account added"),
      expect.objectContaining({ message: "Auth0 is down" }),
    );
  });

  it("reports a record whose body isn't an Event as a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = bufferedHandler(async () => {}, open);
    const [record] = batch(envelope("Account added", {})).Records;

    const response = await handler({
      Records: [{ ...record, body: "not json" }],
    });

    expect(response).toEqual({
      batchItemFailures: [{ itemIdentifier: "message-1" }],
    });
  });
});

describe("a buffered subscriber's handler under Maintenance", () => {
  it("hands the whole batch back, handling none of it, while its App is under Maintenance", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const handled: string[] = [];
    const handler = bufferedHandler(
      async (each) => {
        handled.push(each["detail-type"]);
      },
      { app: "worker", maintenance: under("worker") },
    );

    const response = await handler(
      batch(
        envelope("Account added", { id: "01KH00000000000000000000B1" }),
        envelope("Account changed", { id: "01KH00000000000000000000B2" }),
      ),
    );

    expect(handled).toEqual([]);
    expect(response).toEqual({
      batchItemFailures: [
        { itemIdentifier: "message-1" },
        { itemIdentifier: "message-2" },
      ],
    });
  });

  it("logs that it handed the batch back", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = bufferedHandler(async () => {}, {
      app: "worker",
      maintenance: under("worker"),
    });

    await handler(
      batch(envelope("Account added", { id: "01KH00000000000000000000B1" })),
    );

    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/worker is under Maintenance/),
    );
  });

  it("handles the batch as before while only another App is under Maintenance", async () => {
    const handled: string[] = [];
    const handler = bufferedHandler(
      async (each) => {
        handled.push(each["detail-type"]);
      },
      { app: "worker", maintenance: under("account") },
    );

    const response = await handler(
      batch(envelope("Account added", { id: "01KH00000000000000000000B1" })),
    );

    expect(handled).toEqual(["Account added"]);
    expect(response).toEqual(acknowledged);
  });

  it("writes nothing for a batch it hands back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = subscriberHandler<FixtureDatabase>({
      app: "worker",
      maintenance: under("worker"),
      connection,
      receive: async (db, event) => {
        if (event.source !== "poc.settings") await addToOutbox(db, event);
      },
    });

    const response = await handler(
      batch(
        envelope("Account added", {
          id: "01KH00000000000000000000M1",
          by,
          account,
        }),
      ),
    );

    expect(response).toEqual(failed);
    expect(
      await db
        .selectFrom("outbox")
        .select("id")
        .where("id", "=", "01KH00000000000000000000M1")
        .execute(),
    ).toEqual([]);
  });
});
