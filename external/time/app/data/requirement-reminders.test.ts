// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { requirementNotYetBookedDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import type { SchedulingRule } from "../lib/scheduling.ts";
import { createPoliciesData } from "./policies.server.ts";
import { remindRequirements } from "./requirement-reminders.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// The Requirement reminders (ADR 0074, ADR 0079): each run reminds a
// Worker, and through the Inbox their Approvers, of a Requirement not yet
// booked 28 days before the last day its Block could start, once per
// Requirement and Leave year, ever. Portugal's Annual leave needs 2 weeks
// in one go between 1 May and 30 September, its Leave year from 1
// January. Monday to Friday, the last start in 2026 is Thursday 17
// September, 10 Working days before Wednesday 30 September, so it's due
// from Thursday 20 August; in 2027, Friday 17 September, due from Friday
// 20 August 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) => {
  const found = seededWorkers.find((worker) => worker.name === name)!;
  return {
    ...found,
    user: { id: `auth0|${found.email}`, name: found.name, email: found.email },
  };
};
const joao = worker("João Ferreira");
const ines = worker("Inês Carvalho");

const twoWeeksInSummer: SchedulingRule = {
  kind: "requirement",
  id: "01JREQUIREMENT0000000000PT",
  length: { amount: 2, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
};

let annual: { id: string };

/** The `Requirement not yet booked` Events in the outbox. */
async function reminders() {
  const rows = await db
    .selectFrom("outbox")
    .select(["source", "detail"])
    .where("detailType", "=", "Requirement not yet booked")
    .execute();
  return rows.map(({ source, detail }) => ({
    source,
    ...requirementNotYetBookedDetail.parse(detail),
  }));
}

/** Whom the `Requirement not yet booked` Events in the outbox remind. */
const remindedWorkers = async () =>
  (await reminders()).map(({ workerId }) => workerId);

beforeAll(async () => {
  const policies = createPoliciesData(db, alice, memoryPublisher());
  const leave = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!leave.ok) throw new Error("Annual leave was refused");
  annual = leave.value;
  const counted = {
    approval: true,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
  } as const;
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, annual.id, counted, setUpDay);
  const portugal = await policies.addPolicy({
    country: "PT",
    region: null,
    accountId: null,
  });
  if (!portugal.ok) throw new Error("Portugal's Policy was refused");
  const set = await policies.setPolicyType(
    portugal.value.id,
    annual.id,
    {
      ...counted,
      counting: { ...counted.counting, schedulingRules: [twoWeeksInSummer] },
    },
    setUpDay,
  );
  if (!set.ok) throw new Error("Portugal's Annual leave was refused");
  // Luxembourg's is Portugal's after a Waiting period of 3 months.
  const luxembourg = await policies.addPolicy({
    country: "LU",
    region: null,
    accountId: null,
  });
  if (!luxembourg.ok) throw new Error("Luxembourg's Policy was refused");
  const waited = await policies.setPolicyType(
    luxembourg.value.id,
    annual.id,
    {
      ...counted,
      counting: {
        ...counted.counting,
        schedulingRules: [twoWeeksInSummer],
        waitingPeriod: {
          length: 3,
          unit: "months",
          variant: "nothingUntilEnd",
        },
      },
    },
    setUpDay,
  );
  if (!waited.ok) throw new Error("Luxembourg's Annual leave was refused");
  // Inês books hers in July: 2 weeks, Monday 6 to Friday 17.
  const booked = await createTimeOffData(
    db,
    ines.user,
    memoryPublisher(),
  ).addTimeOff(
    {
      workerId: ines.id,
      typeId: annual.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-17",
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-06-01",
  );
  if (!booked.ok) throw new Error(`Refused: ${JSON.stringify(booked)}`);
});

beforeEach(async () => {
  await db.deleteFrom("outbox").execute();
});

afterEach(async () => {
  await owner
    .updateTable("workerCopies")
    .set({ country: "PT", startDate: joao.startDate, leavingDate: null })
    .where("id", "=", joao.id)
    .execute();
});

describe("Reminding a Worker of a Requirement still to book", () => {
  it("reminds them 28 days before its Block's last start, by System, then never again", async () => {
    expect(await remindRequirements(db, "2026-08-19")).toBe(0);
    expect(await reminders()).toEqual([]);

    expect(await remindRequirements(db, "2026-08-20")).toBe(1);
    expect(await reminders()).toEqual([
      {
        source: "poc.time",
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: { id: "system", name: "System", email: "" },
        workerId: joao.id,
        workerName: "João Ferreira",
        typeId: annual.id,
        typeName: "Annual leave",
        leaveYear: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
        rule: "2 weeks in one go between 1 May and 30 Sep",
        season: { firstDay: "2026-05-01", lastDay: "2026-09-30" },
        lastStart: "2026-09-17",
        paths: { worker: "/my-time-off", approvers: `/team/${joao.id}` },
      },
    ]);

    await db.deleteFrom("outbox").execute();
    expect(await remindRequirements(db, "2026-08-21")).toBe(0);
    expect(await remindRequirements(db, "2026-09-17")).toBe(0);
    expect(await reminders()).toEqual([]);
  });

  it("catches up a run missed, up to the last start, and never after it", async () => {
    // 2027's: a run missed on Friday 20 August is caught up on Monday 23,
    // for Inês too, her July Time off being 2026's.
    expect(await remindRequirements(db, "2027-08-23")).toBe(2);
    expect((await remindedWorkers()).sort()).toEqual([joao.id, ines.id].sort());
    // 2030's last start is Tuesday 17 September: a first run after it
    // reminds nobody.
    await db.deleteFrom("outbox").execute();
    expect(await remindRequirements(db, "2030-09-18")).toBe(0);
    expect(await reminders()).toEqual([]);
  });

  it("doesn't remind a Worker whose Requirement is booked", async () => {
    await remindRequirements(db, "2026-08-20");
    expect(await remindedWorkers()).not.toContain(ines.id);
  });

  it("doesn't remind a Worker who has left by the last start", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2028-09-10" })
      .where("id", "=", joao.id)
      .execute();
    // 2028's last start is Monday 18 September, 10 Working days before
    // Friday 29 September: Inês is reminded, João isn't.
    expect(await remindRequirements(db, "2028-08-31")).toBe(1);
    expect(await remindedWorkers()).not.toContain(joao.id);
  });

  it("doesn't remind a Worker of a Requirement that doesn't apply to them", async () => {
    // Starting on Thursday 27 September 2029, the 2 weeks are cut down to
    // 2.5 days, more than the 2 Working days left of the Season.
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2029-09-27" })
      .where("id", "=", joao.id)
      .execute();
    expect(await remindRequirements(db, "2029-09-05")).toBe(1);
    expect(await remindedWorkers()).not.toContain(joao.id);
  });

  it("reminds them of a Requirement cut down by a Waiting period, by its own last start", async () => {
    // Starting on 1 February 2031, earning from 1 May: 245 of 365 days cut
    // 10 days to 6.5. The last start is Monday 22 September, 7 Working
    // days before Tuesday 30, so it's due from Monday 25 August.
    await owner
      .updateTable("workerCopies")
      .set({ country: "LU", startDate: "2031-02-01" })
      .where("id", "=", joao.id)
      .execute();
    await remindRequirements(db, "2031-08-24");
    expect(await remindedWorkers()).not.toContain(joao.id);

    await remindRequirements(db, "2031-08-25");
    expect(
      (await reminders()).filter(({ workerId }) => workerId === joao.id),
    ).toMatchObject([
      {
        rule: "6.5 days in one go between 1 May and 30 Sep",
        lastStart: "2031-09-22",
      },
    ]);
  });

  it("doesn't remind them of a Requirement whose Season is over before the Waiting period is", async () => {
    // Starting on 1 July 2032, earning from 1 October.
    await owner
      .updateTable("workerCopies")
      .set({ country: "LU", startDate: "2032-07-01" })
      .where("id", "=", joao.id)
      .execute();
    await remindRequirements(db, "2032-09-20");
    expect(await remindedWorkers()).not.toContain(joao.id);
  });

  it("names the days of a Type in calendar days, in its rule and in what's still to book", async () => {
    const policies = createPoliciesData(db, alice, memoryPublisher());
    const tuvalu = await policies.addPolicy({
      country: "TV",
      region: null,
      accountId: null,
    });
    if (!tuvalu.ok) throw new Error("Tuvalu's Policy was refused");
    const set = await policies.setPolicyType(
      tuvalu.value.id,
      annual.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 30,
          carryOver: noCarryOver,
          schedulingRules: [
            { ...twoWeeksInSummer, length: { amount: 14, unit: "days" } },
            {
              kind: "total",
              id: "01JREQUIREMENT0000000000TV",
              length: { amount: 20, unit: "days" },
            },
          ],
        },
      },
      setUpDay,
    );
    if (!set.ok) throw new Error("Tuvalu's Annual leave was refused");
    await owner
      .updateTable("workerCopies")
      .set({ country: "TV" })
      .where("id", "=", joao.id)
      .execute();
    const remindedOf = async () =>
      (await reminders()).filter(({ workerId }) => workerId === joao.id);

    await remindRequirements(db, "2033-08-25");
    expect(await remindedOf()).toMatchObject([
      {
        rule: "14 calendar days in one go between 1 May and 30 Sep",
        lastStart: "2033-09-17",
      },
    ]);

    await db.deleteFrom("outbox").execute();
    await remindRequirements(db, "2033-11-25");
    expect(await remindedOf()).toMatchObject([
      {
        rule: "20 calendar days in the Leave year",
        stillToBook: "20 calendar days",
        lastStart: "2033-12-12",
      },
    ]);
  });
});
