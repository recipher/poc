// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { writerPaused } from "@poc/auth/maintenance";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { detailSchemas, type TimeEvent } from "@poc/events";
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

import { asWorkforceManager } from "./decide-as-shown.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { doesNotCount } from "../app/lib/policies.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import { carryOverJob } from "./carry-over-job.ts";
import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// `TimeCarryOverJob`'s reminders (ADR 0074), as `time_app`, published by
// Time's own publisher to a fake EventBridge endpoint, as the outbox
// sweep's test does: a run makes the missing Carry-overs, then sends the
// reminders due, then drains the outbox. The Default Policy carries up
// to 5 days of Annual leave for 3 months, so days carried out of 2026 may
// be used until 31 March 2027, and are due a reminder from 3 March.
// Sickness protects it for 12 months: Luka was off sick for 3 days in
// 2026, so 3 days of his are protected until 31 December 2027, due a
// reminder of their own from 3 December. Long service leave carries all
// of its 10 days for 15 months (ADR 0088), so days carried out of 2026 may
// be used until 31 March 2028: they pass into the Carry-over into 2028,
// and are reminded from 3 March 2028, once, as the year they came from.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const luka = seededWorkers.find(({ name }) => name === "Luka Kovačević")!;

/** Each PutEvents entry the fake EventBridge endpoint was given. */
let entries: Record<string, string>[] = [];
let server: Server;
let connection: object;
let annual: { id: string };
let longService: { id: string };

/** The job's handler, run at five past midnight UTC on `day`. */
const jobOn = (day: string) =>
  carryOverJob({
    connection: () => connection as never,
    publisher,
    paused: writerPaused("time"),
    now: () => new Date(`${day}T00:05:00Z`),
  });

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const { Entries } = JSON.parse(body) as {
        Entries: Record<string, string>[];
      };
      entries.push(...Entries);
      response.writeHead(200, {
        "content-type": "application/x-amz-json-1.1",
      });
      response.end(
        JSON.stringify({
          FailedEntryCount: 0,
          Entries: Entries.map(() => ({ EventId: "e" })),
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
  connection = { ...appConnection("time", database), ssl: false };
  Object.assign(process.env, {
    SST_RESOURCE_Bus: JSON.stringify({
      name: "poc-qa-Bus",
      arn: "arn:aws:events:eu-west-2:123456789012:event-bus/poc-qa-Bus",
    }),
    AWS_ENDPOINT_URL_EVENTBRIDGE: `http://localhost:${port}`,
    AWS_REGION: "eu-west-2",
    AWS_ACCESS_KEY_ID: "test",
    AWS_SECRET_ACCESS_KEY: "test",
  });

  const policies = createPoliciesData(db, alice, memoryPublisher<TimeEvent>());
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  const sicknessAdded = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!sicknessAdded.ok) throw new Error("Sickness was refused");
  const sickness = sicknessAdded.value;
  const longServiceAdded = await policies.addType({
    name: "Long service leave",
    family: "leave",
  });
  if (!longServiceAdded.ok) throw new Error("Long service leave was refused");
  longService = longServiceAdded.value;
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    longService.id,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 10,
        carryOver: {
          tiers: [{ cap: "unlimited", expiryMonths: 15 }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    sickness.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    },
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    annual.id,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [{ typeId: sickness.id, expiryMonths: 12 }],
        },
      },
    },
    setUpDay,
  );
  const recorded = await createTimeOffData(
    db,
    alice,
    memoryPublisher<TimeEvent>(),
  ).addTimeOff(
    {
      workerId: luka.id,
      typeId: sickness.id,
      firstDay: "2026-11-10",
      lastDay: "2026-11-12",
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-12-01",
    { recording: { roles: asWorkforceManager } },
  );
  if (!recorded.ok) throw new Error("Luka's Sickness was refused");
  // Carry-overs went live on 1 December 2026.
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  entries = [];
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify({}));
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const reminders = () =>
  entries.filter(({ DetailType }) => DetailType === "Carry-over expiring");

/** Luka's reminders sent to the Bus. */
const lukasReminders = () =>
  reminders().filter(
    ({ Detail }) =>
      (JSON.parse(Detail) as { workerId: string }).workerId === luka.id,
  );

describe("TimeCarryOverJob's reminders", () => {
  it("makes the Carry-overs when the year ends, reminding none before they're due", async () => {
    await jobOn("2027-01-05")();

    const made = await db.selectFrom("carryOvers").select("workerId").execute();
    expect(made.map(({ workerId }) => workerId)).toContain(luka.id);
    expect(reminders()).toEqual([]);
  });

  it("sends each Worker's reminder to the Bus 28 days before their carried days lapse", async () => {
    await jobOn("2027-03-03")();

    const { id: carryOverId } = await db
      .selectFrom("carryOvers")
      .select("id")
      .where("workerId", "=", luka.id)
      .where("typeId", "=", annual.id)
      .executeTakeFirstOrThrow();
    const lukas = reminders().filter(
      ({ Detail }) =>
        (JSON.parse(Detail) as { workerId: string }).workerId === luka.id,
    );
    expect(lukas).toEqual([
      {
        Source: "poc.time",
        DetailType: "Carry-over expiring",
        EventBusName: "poc-qa-Bus",
        Detail: expect.any(String) as string,
      },
    ]);
    const detail: unknown = JSON.parse(lukas[0].Detail);
    expect(detail).toEqual({
      id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
      by: { id: "system", name: "System", email: "" },
      carryOverId,
      workerId: luka.id,
      typeId: annual.id,
      typeName: "Annual leave",
      unusedDays: 5,
      lastDay: "2027-03-31",
      carriedFromYear: 2026,
      carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
    });
    for (const { Detail } of reminders()) {
      expect(
        detailSchemas["Carry-over expiring"].schema.safeParse(
          JSON.parse(Detail),
        ).success,
      ).toBe(true);
    }
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("sends nothing more on a second run", async () => {
    await jobOn("2027-03-04")();

    expect(reminders()).toEqual([]);
  });

  it("sends a reminder of its own for each part of a Carry-over's Protected days, naming the Type that protected it and the year it came from, once", async () => {
    await jobOn("2027-12-02")();
    expect(reminders()).toEqual([]);

    await jobOn("2027-12-03")();
    const { id: carryOverId } = await db
      .selectFrom("carryOvers")
      .select("id")
      .where("workerId", "=", luka.id)
      .where("typeId", "=", annual.id)
      .executeTakeFirstOrThrow();
    const details: unknown[] = reminders().map(({ Detail }) =>
      JSON.parse(Detail),
    );
    expect(details).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: { id: "system", name: "System", email: "" },
        carryOverId,
        workerId: luka.id,
        typeId: annual.id,
        typeName: "Annual leave",
        unusedDays: 3,
        lastDay: "2027-12-31",
        protectedBy: "Sickness",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      },
    ]);
    expect(
      detailSchemas["Carry-over expiring"].schema.safeParse(details[0]).success,
    ).toBe(true);
    entries = [];

    await jobOn("2027-12-04")();
    expect(reminders()).toEqual([]);
  });

  it("sends a reminder of its own for each Tier part, naming the year its days came from, once, as the latest Carry-over they passed into", async () => {
    await jobOn("2028-01-05")();
    await jobOn("2028-03-02")();
    expect(lukasReminders()).toEqual([]);

    await jobOn("2028-03-03")();
    const into2028 = async (typeId: string) =>
      (
        await db
          .selectFrom("carryOvers")
          .select("id")
          .where("workerId", "=", luka.id)
          .where("typeId", "=", typeId)
          .where("anchor", "=", "2028-01-01")
          .executeTakeFirstOrThrow()
      ).id;
    const details = lukasReminders().map(
      ({ Detail }) => JSON.parse(Detail) as Record<string, unknown>,
    );
    expect(
      details.sort((a, b) =>
        String(a.typeName).localeCompare(String(b.typeName)),
      ),
    ).toEqual([
      expect.objectContaining({
        carryOverId: await into2028(annual.id),
        typeName: "Annual leave",
        unusedDays: 5,
        lastDay: "2028-03-31",
        carriedFromYear: 2027,
        carriedFrom: { firstDay: "2027-01-01", lastDay: "2027-12-31" },
      }),
      expect.objectContaining({
        carryOverId: await into2028(longService.id),
        typeName: "Long service leave",
        unusedDays: 10,
        lastDay: "2028-03-31",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      }),
    ]);
    for (const detail of details) {
      expect(detailSchemas["Carry-over expiring"].schema.parse(detail)).toEqual(
        detail,
      );
    }
    entries = [];

    await jobOn("2028-03-04")();
    expect(lukasReminders()).toEqual([]);
  });
});
