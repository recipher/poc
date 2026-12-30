// @vitest-environment node
import { writerPaused } from "@poc/auth/maintenance";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { noCarryOver } from "../app/lib/policies.ts";
import { carryOverJob } from "./carry-over-job.ts";
import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// `TimeCarryOverJob`'s Requirement reminders (ADR 0074, ADR 0079), and
// those of requests still waiting (ADR 0126), as
// `time_app`: after the Carry-overs and their reminders, a run sends the
// Requirement reminders due, then drains the outbox; under Maintenance it
// sends none (ADR 0048). Portugal's Annual leave needs 2 weeks in one go
// between 1 May and 30 September, due a reminder from 20 August 2026.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const joao = seededWorkers.find(({ name }) => name === "João Ferreira")!;
const kenji = seededWorkers.find(({ name }) => name === "Kenji Watanabe")!;
const ines = seededWorkers.find(({ name }) => name === "Inês Carvalho")!;

let connection: object;
let annual: string;

/** The job's handler at five past midnight UTC on 20 August 2026. */
function job(publisher = memoryPublisher<TimeEvent>(), value: object = {}) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
  return carryOverJob({
    connection: () => connection as never,
    publisher,
    paused: writerPaused("time"),
    now: () => new Date("2026-08-20T00:05:00Z"),
  });
}

/** Whom the `Requirement not yet booked` Events `published` remind. */
const reminded = (published: readonly TimeEvent[]) =>
  published.flatMap(({ detailType, detail }) =>
    detailType === "Requirement not yet booked"
      ? [(detail as { workerId: string }).workerId]
      : [],
  );

beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  connection = { ...appConnection("time", database), ssl: false };

  const policies = createPoliciesData(db, alice, memoryPublisher<TimeEvent>());
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value.id;
  const counted = {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  } as const;
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, counted, setUpDay);
  const portugal = await policies.addPolicy({
    country: "PT",
    region: null,
    accountId: null,
  });
  if (!portugal.ok) throw new Error("Portugal's Policy was refused");
  const set = await policies.setPolicyType(
    portugal.value.id,
    added.value.id,
    {
      ...counted,
      counting: {
        ...counted.counting,
        schedulingRules: [
          {
            kind: "requirement",
            id: "01JREQUIREMENT0000000000PT",
            length: { amount: 2, unit: "weeks" },
            season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
          },
        ],
      },
    },
    setUpDay,
  );
  if (!set.ok) throw new Error("Portugal's Annual leave was refused");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("TimeCarryOverJob's Requirement reminders", () => {
  it("sends none under Maintenance", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const publisher = memoryPublisher<TimeEvent>();

    await job(publisher, {
      apps: { time: { since: "2026-08-19T09:00:00Z" } },
    })();

    expect(reminded(publisher.published)).toEqual([]);
  });

  it("announces each due through the outbox to the Bus, after the Carry-overs'", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const publisher = memoryPublisher<TimeEvent>();

    await job(publisher)();

    expect(log).toHaveBeenCalledWith("Reminded 2 Requirements on 2026-08-20.");
    expect(reminded(publisher.published).sort()).toEqual(
      [joao.id, ines.id].sort(),
    );
    expect(
      await db
        .selectFrom("outbox")
        .select("detailType")
        .where("detailType", "=", "Requirement not yet booked")
        .execute(),
    ).toEqual([]);
  });
});

it("then reminds of the requests still waiting for a decision", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const added = await createTimeOffData(
    db,
    alice,
    memoryPublisher<TimeEvent>(),
  ).addTimeOff(
    {
      workerId: kenji.id,
      typeId: annual,
      firstDay: "2026-08-24",
      lastDay: "2026-08-25",
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-08-17",
  );
  if (!added.ok) throw new Error(`Refused: ${added.failure}`);
  await db
    .updateTable("timeOff")
    .set({ atStepSince: new Date("2026-08-17T09:00:00Z") })
    .where("id", "=", added.value.id)
    .execute();
  const publisher = memoryPublisher<TimeEvent>();

  await job(publisher)();
  await job(publisher)();

  expect(log).toHaveBeenCalledWith("Reminded of 1 requests on 2026-08-20.");
  expect(log).toHaveBeenCalledWith("Reminded of 0 requests on 2026-08-20.");
  expect(
    publisher.published.flatMap(({ detailType, detail }) =>
      detailType === "Time off awaiting approval"
        ? [(detail as { timeOff: { id: string } }).timeOff.id]
        : [],
    ),
  ).toEqual([added.value.id]);
});
