// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { Tier, TypeSettings } from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";

// A run that catches up (ADR 0106): it closes every Leave year that has
// ended since a Worker's last Carry-over, oldest first, each by what the
// one before carried. Under the Default Policy, whose Leave year runs from
// 1 January, 2026 is closed on 5 January 2027, then no run works for two
// years, until 5 January 2029. Nobody takes any Time off.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const luka = worker("Luka Kovačević");
const oliver = worker("Oliver Bennett");

const caughtUpOn = "2029-01-05";

/** 10 days a Leave year, all of what's left carrying for `expiryMonths`. */
const tenDays = (expiryMonths: Tier["expiryMonths"] = null): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 10,
    carryOver: {
      tiers: [{ cap: "unlimited", expiryMonths }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

let types = 0;
/** A new Type the Default Policy counts by `settings` from the day `since`. */
async function counted(since: string, settings = tenDays()) {
  types += 1;
  const added = await policies.addType({
    name: `Leave ${types}`,
    family: "leave",
  });
  if (!added.ok) throw new Error("The Type was refused");
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, added.value.id, settings, since);
  return added.value.id;
}

/** The Worker's Carry-overs of `typeId`, oldest first: the year each closed and what it carried. */
const closedOf = async ({ id }: { id: string }, typeId: string) =>
  (await readCarryOvers(db, [id]))
    .filter((carryOver) => carryOver.typeId === typeId)
    .map(({ yearLastDay, leftOver, days }) => ({
      yearLastDay,
      leftOver,
      days,
    }));

const yearsClosed = async (who: { id: string }, typeId: string) =>
  (await closedOf(who, typeId)).map(({ yearLastDay }) => yearLastDay);

const goLive = (on: string) =>
  sql`update carry_over_go_live set go_live = ${on}`.execute(owner);

const forget = (who: { id: string }, typeId: string, yearLastDay: string) =>
  owner
    .deleteFrom("carryOvers")
    .where("workerId", "=", who.id)
    .where("typeId", "=", typeId)
    .where("yearLastDay", "=", yearLastDay)
    .execute();

beforeEach(async () => {
  await sql`
    truncate carry_overs, policy_type_counting_since, policy_types cascade
  `.execute(owner);
  await goLive("2026-12-01");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("A run after others failed", () => {
  it("closes every Leave year ended since the last Carry-over, each bringing forward what the one before carried", async () => {
    const annual = await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");

    await makeCarryOvers(db, caughtUpOn);

    expect(await closedOf(luka, annual)).toEqual([
      { yearLastDay: "2026-12-31", leftOver: 10, days: 10 },
      { yearLastDay: "2027-12-31", leftOver: 20, days: 20 },
      { yearLastDay: "2028-12-31", leftOver: 30, days: 30 },
    ]);
  });

  it("passes days that outlast a year through it, and lapses them only in the year they're to be used by", async () => {
    const annual = await counted("2026-01-01", tenDays(24));
    await makeCarryOvers(db, "2027-01-05");

    await makeCarryOvers(db, caughtUpOn);

    // 2026's 10 pass through 2027, to use by 31 December 2028, gone by
    // the day of the run: 2028 lapses them, and passes on 2027's own 10.
    const carried = (await readCarryOvers(db, [luka.id])).filter(
      ({ typeId }) => typeId === annual,
    );
    expect(
      carried.map(({ leftOver, days, parts = [] }) => ({
        leftOver,
        days,
        passing: parts.map(({ days, useBy }) => ({ days, useBy })),
      })),
    ).toEqual([
      { leftOver: 10, days: 10, passing: [] },
      {
        leftOver: 20,
        days: 10,
        passing: [{ days: 10, useBy: "2028-12-31" }],
      },
      {
        leftOver: 20,
        days: 10,
        passing: [{ days: 10, useBy: "2029-12-31" }],
      },
    ]);
  });

  it("changes nothing run again", async () => {
    await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    await makeCarryOvers(db, caughtUpOn);
    const before = await readCarryOvers(db, [luka.id, oliver.id]);

    expect(await makeCarryOvers(db, caughtUpOn)).toBe(0);

    expect(await readCarryOvers(db, [luka.id, oliver.id])).toEqual(before);
  });

  it("closes only the last ended Leave year of a Worker with no Carry-over", async () => {
    const annual = await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    await forget(oliver, annual, "2026-12-31");

    await makeCarryOvers(db, caughtUpOn);

    expect(await yearsClosed(oliver, annual)).toEqual(["2028-12-31"]);
  });

  it("closes no Leave year that ended before go-live", async () => {
    const annual = await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    await goLive("2028-01-01");

    await makeCarryOvers(db, caughtUpOn);

    expect(await yearsClosed(luka, annual)).toEqual([
      "2026-12-31",
      "2028-12-31",
    ]);
  });

  it("closes only the Leave years a Worker was employed past", async () => {
    const annual = await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    const leaves = (leavingDate: string | null) =>
      owner
        .updateTable("workerCopies")
        .set({ leavingDate })
        .where("id", "=", luka.id)
        .execute();
    await leaves("2028-06-30");

    await makeCarryOvers(db, caughtUpOn);
    await leaves(null);

    expect(await yearsClosed(luka, annual)).toEqual([
      "2026-12-31",
      "2027-12-31",
    ]);
  });
});

describe("Each Type, in a run after others failed", () => {
  it("goes by its own last Carry-over", async () => {
    const annual = await counted("2026-01-01");
    const study = await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    await makeCarryOvers(db, "2028-01-05");
    await forget(luka, study, "2027-12-31");

    await makeCarryOvers(db, caughtUpOn);

    const all = ["2026-12-31", "2027-12-31", "2028-12-31"];
    expect(await yearsClosed(luka, annual)).toEqual(all);
    expect(await yearsClosed(luka, study)).toEqual(all);
  });

  it("newly counted per Leave year, closes only those that ended since it was", async () => {
    await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    const from2027 = await counted("2027-06-01");
    const from2028 = await counted("2028-03-01");
    const from2029 = await counted("2029-01-02");

    await makeCarryOvers(db, caughtUpOn);

    expect(await yearsClosed(luka, from2027)).toEqual([
      "2027-12-31",
      "2028-12-31",
    ]);
    expect(await yearsClosed(luka, from2028)).toEqual(["2028-12-31"]);
    expect(await yearsClosed(luka, from2029)).toEqual([]);
  });
});

describe("A Worker whose Leave years can't all be closed", () => {
  it("has none closed, while the rest do, and all of them by the next run", async () => {
    const annual = await counted("2026-01-01");
    await makeCarryOvers(db, "2027-01-05");
    // Luka's 2028 can't be written; his 2027 can.
    await sql`
      create function refuse_luka() returns trigger language plpgsql as $$
      begin
        if new.worker_id = ${sql.lit(luka.id)}
          and new.year_last_day = '2028-12-31' then
          raise exception 'Luka refused';
        end if;
        return new;
      end $$`.execute(owner);
    await sql`
      create trigger refuse_luka before insert on carry_overs
      for each row execute function refuse_luka()`.execute(owner);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(makeCarryOvers(db, caughtUpOn)).rejects.toThrow(
      "Couldn't make the Carry-overs of 1 Worker",
    );
    const all = ["2026-12-31", "2027-12-31", "2028-12-31"];
    expect(await yearsClosed(luka, annual)).toEqual(["2026-12-31"]);
    expect(await yearsClosed(oliver, annual)).toEqual(all);

    await sql`drop trigger refuse_luka on carry_overs`.execute(owner);
    await makeCarryOvers(db, caughtUpOn);
    expect(await yearsClosed(luka, annual)).toEqual(all);
  });
});
