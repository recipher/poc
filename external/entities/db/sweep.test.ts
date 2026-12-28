// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { detailSchemas, type EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { createEntitiesData } from "../app/data/legal-entities.server.ts";
import { handler } from "./sweep.ts";
import type { DB } from "./types.ts";
import { monthlyPayGroup } from "../app/test/pay-groups.ts";
import { recipherPayroll } from "../app/test/payroll-providers.ts";
import { ukPayrollTeam } from "../app/test/operations-teams.ts";

const db = await testDb<DB>();

/** Each PutEvents entry the fake EventBridge endpoint was given. */
let entries: Record<string, string>[] = [];
/** Whether the fake endpoint refuses every entry, as a throttled Bus does. */
let refusing = false;
let server: Server;

/**
 * `EntitiesOutboxSweep`'s links, `EntitiesDatabase` pointed at this file's
 * copy and the platform's `Bus`, and EventBridge at a fake endpoint.
 */
beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const { Entries } = JSON.parse(body) as {
        Entries: Record<string, string>[];
      };
      if (!refusing) entries.push(...Entries);
      const answers = Entries.map(() =>
        refusing
          ? { ErrorCode: "ThrottlingException", ErrorMessage: "Slow down" }
          : { EventId: "e" },
      );
      response.writeHead(200, {
        "content-type": "application/x-amz-json-1.1",
      });
      response.end(
        JSON.stringify({
          FailedEntryCount: refusing ? answers.length : 0,
          Entries: answers,
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  Object.assign(process.env, {
    SST_RESOURCE_EntitiesDatabase: JSON.stringify({
      ...appConnection("entities", database),
      ssl: false,
    }),
    SST_RESOURCE_Bus: JSON.stringify({
      name: "poc-qa-Bus",
      arn: "arn:aws:events:eu-west-2:123456789012:event-bus/poc-qa-Bus",
    }),
    AWS_ENDPOINT_URL_EVENTBRIDGE: `http://localhost:${port}`,
    AWS_REGION: "eu-west-2",
    AWS_ACCESS_KEY_ID: "test",
    AWS_SECRET_ACCESS_KEY: "test",
  });
});

afterAll(() => {
  server.close();
});

let fga: Server;
/** Each tuple request the fake FGA was given, and whether it answers. */
let writes: { writes?: { tuple_keys: object[] } }[] = [];
let down = false;

beforeAll(async () => {
  fga = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (!down) writes.push(JSON.parse(body));
      response.writeHead(down ? 500 : 200, {
        "content-type": "application/json",
      });
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => fga.listen(0, resolve));
  const { port } = fga.address() as AddressInfo;
  process.env.SST_RESOURCE_EntitiesFgaWriter = JSON.stringify({
    apiUrl: `http://localhost:${port}`,
    storeId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    modelId: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
  });
});
afterAll(() => {
  fga.close();
});
beforeEach(() => {
  writes = [];
  down = false;
});

beforeEach(() => {
  entries = [];
  refusing = false;
});

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

/**
 * Adds a Legal Entity, with its first Pay group, and Archives it while the
 * Bus is unreachable, so all three Events stay in the outbox for the sweep.
 */
async function leftInTheOutbox(legalName: string) {
  // Each write's publish fails, logged: the sweep publishes what's left.
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const data = createEntitiesData(
    db,
    alice,
    memoryPublisher<EntitiesEvent>({ throws: new Error("unreachable") }),
  );
  const added = await data.addLegalEntity({
    belongsTo: "01KH2DJ200SHCYE5YWRWCEN6CD",
    legalName,
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  await data.archiveLegalEntity(added.value.id);
  expect(error).toHaveBeenCalledWith(
    "Couldn't publish the outbox after a write; the sweep will.",
    new Error("unreachable"),
  );
  error.mockRestore();
  return added.value.id;
}

describe("EntitiesOutboxSweep", () => {
  it("puts what the drains left on the platform's Bus, in @poc/events' shapes, and empties the outbox", async () => {
    const id = await leftInTheOutbox("Acme Holdings Ltd");

    await handler();

    expect(
      entries.map(({ EventBusName, Source, DetailType }) => ({
        EventBusName,
        Source,
        DetailType,
      })),
    ).toEqual([
      {
        EventBusName: "poc-qa-Bus",
        Source: "poc.entities",
        DetailType: "Legal Entity added",
      },
      {
        EventBusName: "poc-qa-Bus",
        Source: "poc.entities",
        DetailType: "Pay group added",
      },
      {
        EventBusName: "poc-qa-Bus",
        Source: "poc.entities",
        DetailType: "Legal Entity archived",
      },
    ]);
    const details = entries.map(({ DetailType, Detail }) =>
      detailSchemas[DetailType as EntitiesEvent["detailType"]].schema.parse(
        JSON.parse(Detail!),
      ),
    );
    expect(
      details.map((detail) =>
        "legalEntity" in detail
          ? detail.legalEntity
          : "payGroup" in detail
            ? detail.payGroup
            : "workingWeek" in detail
              ? detail.workingWeek
              : undefined,
      ),
    ).toEqual([
      expect.objectContaining({ id, archived: false, version: 1 }),
      expect.objectContaining({ legalEntityId: id, version: 1 }),
      expect.objectContaining({ id, archived: true, version: 2 }),
    ]);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("leaves a put the Bus refuses in the outbox, and fails the run", async () => {
    await leftInTheOutbox("Acme Partners Ltd");
    refusing = true;

    await expect(handler()).rejects.toThrow(/weren't published/);

    expect(
      await db.selectFrom("outbox").select("detailType").execute(),
    ).toEqual([
      { detailType: "Legal Entity added" },
      { detailType: "Pay group added" },
      { detailType: "Legal Entity archived" },
    ]);

    // The next run publishes them.
    refusing = false;
    await handler();
    expect(entries).toHaveLength(3);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });
});

describe("EntitiesOutboxSweep's tuple outbox", () => {
  /** Adds pam to the UK Payroll Team, leaving her tuples to the sweep. */
  async function addPam() {
    // No writer, as when the write's own drain fails.
    const added = await createEntitiesData(
      db,
      alice,
      memoryPublisher<EntitiesEvent>(),
      { ownDomains: ["example.com"] },
    ).addOperationsTeamMember(ukPayrollTeam, "pam@example.com");
    if (!added.ok) throw new Error(added.failure);
  }
  const queued = () => db.selectFrom("tupleOutbox").select("id").execute();

  it("writes what the drains left to FGA, and keeps it, failing the run, while FGA doesn't answer", async () => {
    await addPam();
    down = true;

    await expect(handler()).rejects.toThrow(/FGA didn't take the tuples/);
    expect(await queued()).toHaveLength(1);

    down = false;
    await handler();

    expect(writes.flatMap(({ writes }) => writes?.tuple_keys ?? [])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          user: "user:pam@example.com",
          relation: "member",
          object: `operations_team:${ukPayrollTeam}`,
        }),
        expect.objectContaining({
          user: "user:pam@example.com",
          relation: "operations_member",
          object: "app:files",
        }),
      ]),
    );
    expect(await queued()).toEqual([]);
  });
});

describe("EntitiesOutboxSweep under Maintenance", () => {
  const since = "2026-12-10T09:00:00Z";

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await db.deleteFrom("outbox").execute();
  });

  /**
   * `EntitiesOutboxSweep`'s handler, loaded afresh with the Maintenance
   * switch (ADR 0048) at `value`, as a new Lambda container would read it.
   */
  async function sweep(value: object) {
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
    vi.resetModules();
    return (await import("./sweep.ts")).handler;
  }

  it.each([
    ["Entities' entry", { apps: { entities: { since } } }],
    ["the suite's entry", { suite: { since } }],
  ])(
    "skips its run under %s, publishing nothing and keeping the outbox",
    async (_, value) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      await leftInTheOutbox("Acme Paused Ltd");

      await (
        await sweep(value)
      )();

      expect(entries).toEqual([]);
      expect(
        await db.selectFrom("outbox").select("detailType").execute(),
      ).toHaveLength(3);
    },
  );

  it("runs while only another App is under Maintenance", async () => {
    await leftInTheOutbox("Acme Running Ltd");

    await (
      await sweep({ apps: { account: { since } } })
    )();

    expect(entries).toHaveLength(3);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });
});
