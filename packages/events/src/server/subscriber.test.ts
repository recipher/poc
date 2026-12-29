import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql, type Kysely } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import type { BusEvent } from "../index.ts";
import {
  addToOutbox,
  bufferedHandler,
  type BufferedOptions,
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

/** The queue a buffered handler's records come from. */
const queueUrl =
  "https://sqs.eu-west-2.amazonaws.com/123456789012/WorkerEvents";

/** A handler whose App's writers aren't paused. */
const open = { paused: async () => false, queueUrl };

/**
 * An SQS client that records each message it's sent, failing those whose
 * body `refuses` picks, standing in for the one a handler re-sends a
 * handed-back batch through.
 */
function fakeSqs(refuses: (body: string) => boolean = () => false) {
  const sent: unknown[] = [];
  return {
    sent,
    sqs: {
      send: async (command: { input: { MessageBody?: string } }) => {
        if (refuses(command.input.MessageBody ?? "")) {
          throw new Error("Access denied");
        }
        sent.push(command.input);
        return {};
      },
    } as unknown as BufferedOptions["sqs"],
  };
}

/** A handler whose App's writers are paused, re-sending through `sqs`. */
function paused(sqs = fakeSqs().sqs) {
  return { paused: async () => true, sqs, queueUrl };
}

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

  it.each(["Holidays changed", "Holidays announced"])(
    "hands receive Holidays' %s, for a Copy of Holidays",
    async (detailType) => {
      const { received, receive } = recording();
      const handler = subscriberHandler({ ...open, connection, receive });
      const detail = {
        id: "01KH00000000000000000000H1",
        country: "GB",
        year: 2027,
        version: 3,
        holidays: [{ name: "Christmas Day", date: "2027-12-25", regions: [] }],
      };

      await expect(
        handler(batch(envelope(detailType, detail, "poc.holidays"))),
      ).resolves.toEqual(acknowledged);

      expect(received.map(({ event }) => event)).toEqual([
        { source: "poc.holidays", detailType, detail },
      ]);
    },
  );

  it("hands receive Account announced, for an App's Copy of Accounts", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = { id: "01KH00000000000000000000N1", by, account };

    await handler(batch(envelope("Account announced", detail)));

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.account", detailType: "Account announced", detail },
    ]);
  });

  it("hands receive Worker announced, for an App's Copy of Workers", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = {
      id: "01KH00000000000000000000N2",
      by,
      worker: {
        id: "01KH00000000000000000000W1",
        name: "Sanne de Vries",
        role: "Electrician",
        location: "Utrecht",
        status: "Active",
        email: "sanne@x.test",
        country: "NL",
        startDate: "2024-02-29",
        accountId: account.id,
        payGroupId: "01KH00000000000000000000G1",
        archived: false,
        version: 3,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    };

    await handler(batch(envelope("Worker announced", detail, "poc.worker")));

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.worker", detailType: "Worker announced", detail },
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

  it("hands receive Entities' Legal Entity announced, for an App's Copy of Legal Entities", async () => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = {
      id: "01KH00000000000000000000N4",
      by,
      legalEntity: {
        id: "01KH00000000000000000000E1",
        legalName: "Recipher Ltd",
        country: "GB",
        registrationNumber: null,
        accountId: null,
        archived: true,
        version: 4,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    };

    await handler(
      batch(envelope("Legal Entity announced", detail, "poc.entities")),
    );

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.entities", detailType: "Legal Entity announced", detail },
    ]);
  });

  it.each(["Pay group added", "Pay group archived", "Pay group announced"])(
    "hands receive Entities' %s, for Worker's Copy of Pay groups",
    async (detailType) => {
      const { received, receive } = recording();
      const handler = subscriberHandler({ ...open, connection, receive });
      const detail = {
        id: "01KH00000000000000000000N5",
        by,
        payGroup: {
          id: "01KH00000000000000000000G1",
          name: "Monthly",
          legalEntityId: "01KH00000000000000000000E1",
          archived: false,
          version: 2,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      };

      await handler(batch(envelope(detailType, detail, "poc.entities")));

      expect(received.map(({ event }) => event)).toEqual([
        { source: "poc.entities", detailType, detail },
      ]);
    },
  );

  describe.each([
    "Working week added",
    "Working week changed",
    "Working week announced",
  ])("on %s", (detailType) => {
    const detail = {
      id: "01KH00000000000000000000N6",
      by,
      workingWeek: {
        id: "01KH00000000000000000000K1",
        country: "AE",
        days: [1, 2, 3, 4, 5],
        removed: false,
        version: 2,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    };

    it("hands receive Holidays', for a Copy of Working weeks", async () => {
      const { received, receive } = recording();
      const handler = subscriberHandler({ ...open, connection, receive });

      await handler(batch(envelope(detailType, detail, "poc.holidays")));

      expect(received.map(({ event }) => event)).toEqual([
        { source: "poc.holidays", detailType, detail },
      ]);
    });

    it("fails one from Entities, which kept them before", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const { received, receive } = recording();
      const handler = subscriberHandler({ ...open, connection, receive });

      expect(
        await handler(batch(envelope(detailType, detail, "poc.entities"))),
      ).toEqual({ batchItemFailures: [{ itemIdentifier: "message-1" }] });

      expect(received).toEqual([]);
      expect(logged).toHaveBeenCalledOnce();
      logged.mockRestore();
    });
  });

  it.each([
    "Operations team added",
    "Operations team announced",
    "Payroll provider announced",
    "Off-cycle archived",
  ])("hands receive Entities' %s, for Track's Copies", async (detailType) => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const record = {
      id: "01KH00000000000000000000T1",
      archived: false,
      version: 2,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
    };
    const detail = detailType.startsWith("Operations team")
      ? {
          id: "01KH00000000000000000000N7",
          by,
          operationsTeam: { ...record, name: "UK", country: "GB" },
        }
      : detailType.startsWith("Payroll provider")
        ? {
            id: "01KH00000000000000000000N7",
            by,
            payrollProvider: {
              ...record,
              name: "Paytech",
              kind: "partner",
              country: "GB",
            },
          }
        : {
            id: "01KH00000000000000000000N7",
            by,
            offCycle: {
              ...record,
              payGroupId: "01KH00000000000000000000G1",
              name: "December correction",
            },
          };

    await handler(batch(envelope(detailType, detail, "poc.entities")));

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.entities", detailType, detail },
    ]);
  });

  it.each(["Schedule approved", "Schedule announced"])(
    "hands receive Entities' %s, for Track's Pay runs",
    async (detailType) => {
      const { received, receive } = recording();
      const handler = subscriberHandler({ ...open, connection, receive });
      const detail = {
        id: "01KH00000000000000000000N8",
        by,
        schedule: {
          id: "01KH00000000000000000000S1",
          payGroupId: "01KH00000000000000000000G1",
          supplementaryCycleId: null,
          offCycleId: null,
          periodFirstDay: "2027-01-01",
          periodLastDay: "2027-01-31",
          payDate: "2027-01-28",
          number: 1,
          supersededScheduleId: null,
          milestoneSetVersionId: "01KH00000000000000000000M1",
          approvedAt: "2026-12-20T09:30:00.000Z",
          approvedBy: by,
          milestones: [],
        },
      };

      await handler(batch(envelope(detailType, detail, "poc.entities")));

      expect(received.map(({ event }) => event)).toEqual([
        { source: "poc.entities", detailType, detail },
      ]);
    },
  );

  it.each([
    "Pay run added",
    "Pay run changed",
    "Milestone changed",
    "Pay run announced",
  ])("hands receive Track's %s, for Home's Copy of Pay runs", async (type) => {
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });
    const detail = {
      id: "01KH00000000000000000000R8",
      by,
      payRunId: "01KH00000000000000000000R1",
      payRun: {
        id: "01KH00000000000000000000R1",
        payGroupId: "01KH00000000000000000000G1",
        cycleKind: "regular",
        payDate: "2027-01-29",
        status: "not-started",
        cycleArchived: false,
        milestones: [],
        version: 1,
      },
    };

    await handler(batch(envelope(type, detail, "poc.track")));

    expect(received.map(({ event }) => event)).toEqual([
      { source: "poc.track", detailType: type, detail },
    ]);
  });

  it("acknowledges Entities' Payroll provider memberships ending without receiving it, since no Copy is kept of a reminder", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await expect(
      handler(
        batch(
          envelope(
            "Payroll provider memberships ending",
            {
              id: "01KH00000000000000000000EC",
              by,
              payrollProviderId: "01KH00000000000000000000P1",
              payrollProviderName: "Paytech GmbH",
              members: [{ email: "perry@paytech.test", endsOn: "2027-01-10" }],
            },
            "poc.entities",
          ),
        ),
      ),
    ).resolves.toEqual(acknowledged);

    expect(received).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("no Copy is kept of it"),
    );
  });

  it("acknowledges Track's Note added without receiving it, since no Copy is kept of a Note", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { received, receive } = recording();
    const handler = subscriberHandler({ ...open, connection, receive });

    await expect(
      handler(
        batch(
          envelope(
            "Note added",
            {
              id: "01KH00000000000000000000N1",
              by,
              payRunId: "01KH00000000000000000000R1",
            },
            "poc.track",
          ),
        ),
      ),
    ).resolves.toEqual(acknowledged);

    expect(received).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("no Copy is kept of it"),
    );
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
  const two = () =>
    batch(
      envelope("Account added", { id: "01KH00000000000000000000B1" }),
      envelope("Account changed", { id: "01KH00000000000000000000B2" }),
    );

  // A fresh copy's receive count starts at nothing, so however long
  // Maintenance lasts, none of it counts towards `maxReceiveCount`.
  it("puts a copy of each record back on its queue, 15 minutes off, handling none of it, and reports none failed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { sqs, sent } = fakeSqs();
    const handled: string[] = [];
    const handler = bufferedHandler(async (each) => {
      handled.push(each["detail-type"]);
    }, paused(sqs));
    const records = two().Records;

    const response = await handler({ Records: records });

    expect(handled).toEqual([]);
    expect(response).toEqual(acknowledged);
    expect(sent).toEqual(
      records.map(({ body }) => ({
        QueueUrl: queueUrl,
        MessageBody: body,
        DelaySeconds: 900,
      })),
    );
  });

  it("reports a record it couldn't put back as failed, so it comes back as usual", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sqs, sent } = fakeSqs((body) => body.includes("Account changed"));

    const response = await bufferedHandler(async () => {}, paused(sqs))(two());

    expect(response).toEqual({
      batchItemFailures: [{ itemIdentifier: "message-2" }],
    });
    expect(sent).toHaveLength(1);
    expect(log).toHaveBeenCalledOnce();
  });

  it("reports the whole batch failed without its queue's URL", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { sqs, sent } = fakeSqs();

    const response = await bufferedHandler(async () => {}, {
      ...paused(sqs),
      queueUrl: undefined,
    })(two());

    expect(response).toEqual({
      batchItemFailures: [
        { itemIdentifier: "message-1" },
        { itemIdentifier: "message-2" },
      ],
    });
    expect(sent).toEqual([]);
    expect(error).toHaveBeenCalledWith(
      "Couldn't hand a batch back: no POC_EVENTS_QUEUE_URL. It's retried instead.",
    );
    expect(warn).toHaveBeenCalledWith(
      "Handed back a batch of 2: its App is under Maintenance",
    );
  });

  it("puts nothing back while its App is open, a failing Event included", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sqs, sent } = fakeSqs();
    const handler = bufferedHandler(
      async () => {
        throw new Error("Auth0 is down");
      },
      { ...open, sqs },
    );

    const response = await handler(
      batch(envelope("Account added", { id: "01KH00000000000000000000B1" })),
    );

    expect(response).toEqual(failed);
    expect(sent).toEqual([]);
  });

  it("logs that it handed the batch back", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = bufferedHandler(async () => {}, paused());

    await handler(
      batch(envelope("Account added", { id: "01KH00000000000000000000B1" })),
    );

    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/under Maintenance/),
    );
  });

  it("writes nothing for a batch it hands back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = subscriberHandler<FixtureDatabase>({
      ...paused(),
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

    expect(response).toEqual(acknowledged);
    expect(
      await db
        .selectFrom("outbox")
        .select("id")
        .where("id", "=", "01KH00000000000000000000M1")
        .execute(),
    ).toEqual([]);
  });
});
