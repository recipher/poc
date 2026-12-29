// @vitest-environment node
import { writerPaused } from "@poc/auth/maintenance";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { readCarryOvers } from "../app/data/held-carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { noCarryOver } from "../app/lib/policies.ts";
import { carryOverJob } from "./carry-over-job.ts";
import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// `TimeCarryOverJob`'s handler (ADR 0073), as `time_app`: it makes the
// missing Carry-overs by `makeCarryOvers`, as `npm run carry-over` does,
// then drains the outbox; it skips its run under Maintenance (ADR 0048);
// and one Worker's failure is logged while the rest carry on, failing the
// run so that it shows. Its runs are on 5 January 2027, closing 2026.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
// In the Default Policy, the Leave year from 1 January.
const luka = worker("Luka Kovačević");
const oliver = worker("Oliver Bennett");

/** Five past midnight UTC on 5 January 2027. */
const now = () => new Date("2027-01-05T00:05:00Z");

let connection: object;

/** The job's handler, publishing to `publisher`, paused by the switch at `value`. */
function job(publisher = memoryPublisher<TimeEvent>(), value: object = {}) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
  return carryOverJob({
    connection: () => connection as never,
    publisher,
    paused: writerPaused("time"),
    now,
  });
}

/** Whose Carry-overs there are, of Luka and Oliver. */
async function whoseCarryOvers() {
  const carried = await readCarryOvers(db, [luka.id, oliver.id]);
  return [...new Set(carried.map(({ workerId }) => workerId))].sort();
}

const outbox = () => db.selectFrom("outbox").select("detailType").execute();

beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  connection = { ...appConnection("time", database), ssl: false };

  // The Bus is unreachable while the Policy is set, so its Events wait in
  // the outbox for the job to drain.
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const policies = createPoliciesData(
    db,
    alice,
    memoryPublisher<TimeEvent>({ throws: new Error("unreachable") }),
  );
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    added.value.id,
    {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    setUpDay,
  );
  expect(error).toHaveBeenCalled();
  error.mockRestore();

  // Carry-overs went live on 1 December 2026.
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("TimeCarryOverJob under Maintenance", () => {
  const since = "2027-01-04T09:00:00Z";

  it.each([
    ["Time's entry", { apps: { time: { since } } }],
    ["the suite's entry", { suite: { since } }],
  ])(
    "skips its run under %s, making no Carry-overs and keeping the outbox",
    async (_, value) => {
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      const publisher = memoryPublisher<TimeEvent>();

      await job(publisher, value)();

      expect(log).toHaveBeenCalledWith(
        "Skipped the Carry-over job: Time is under Maintenance.",
      );
      expect(await whoseCarryOvers()).toEqual([]);
      expect(publisher.published).toEqual([]);
      expect(await outbox()).not.toEqual([]);
    },
  );
});

describe("TimeCarryOverJob", () => {
  it("logs one Worker's failure, makes the rest's Carry-overs, drains the outbox, and then fails", async () => {
    // Luka's Carry-overs can't be written.
    await sql`
      create function refuse_luka() returns trigger language plpgsql as $$
      begin
        if new.worker_id = ${sql.lit(luka.id)} then
          raise exception 'Luka refused';
        end if;
        return new;
      end $$`.execute(owner);
    await sql`
      create trigger refuse_luka before insert on carry_overs
      for each row execute function refuse_luka()`.execute(owner);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const publisher = memoryPublisher<TimeEvent>();

    await expect(job(publisher)()).rejects.toThrow(
      "Couldn't make the Carry-overs of 1 Worker",
    );

    expect(error).toHaveBeenCalledWith(
      `Couldn't make the Carry-overs of Worker ${luka.id}`,
      expect.objectContaining({ message: "Luka refused" }),
    );
    expect(await whoseCarryOvers()).toEqual([oliver.id]);
    expect(publisher.published.map(({ detailType }) => detailType)).toEqual(
      expect.arrayContaining(["Type added"]),
    );
    expect(await outbox()).toEqual([]);
  });

  it("makes good on the next run", async () => {
    await sql`drop trigger refuse_luka on carry_overs`.execute(owner);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    await job()();

    expect(log).toHaveBeenCalledWith("Made 1 Carry-overs on 2027-01-05.");
    expect(await whoseCarryOvers()).toEqual([luka.id, oliver.id].sort());
  });
});
