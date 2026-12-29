// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountRecord,
  LegalEntityRecord,
  PayGroupRecord,
  WorkerRecord,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Worker's Missing days as the data reads them (ADR 0076): from their
// Effective Policy, Working days, Standing Time off and records, worked out
// on a fixed clock; recording a day or marking it Not worked takes it off.

const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const inigo = seededWorkers.find((worker) => worker.country === "ES")!;
const inigoUser = {
  id: `auth0|${inigo.email}`,
  name: inigo.name,
  email: inigo.email,
};

// Noon UTC on Saturday 20 June 2026: Monday 15 to Friday 19 June are gone.
const now = new Date("2026-06-20T12:00:00Z");

const data = createTimesheetData(db, inigoUser, memoryPublisher());

beforeAll(async () => {
  const policies = createPoliciesData(db, alice, memoryPublisher());
  const added = await policies.addPolicy({
    country: "ES",
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error("Spain's Policy was refused");
  const set = await policies.setTimesheet(added.value.id, {
    state: "required",
    from: "2026-06-15",
  });
  if (!set.ok) throw new Error("Spain's Timesheet was refused");
  const leave = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!leave.ok) throw new Error("Annual leave was refused");
  const { id: defaultId } = await policies.defaultPolicy();
  await policies.setPolicyType(
    defaultId,
    leave.value.id,
    {
      approval: true,
      backdating: "unlimited",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    setUpDay,
  );
  // Tuesday off, still Requested.
  const requested = await createTimeOffData(
    db,
    inigoUser,
    memoryPublisher(),
  ).addTimeOff(
    {
      workerId: inigo.id,
      typeId: leave.value.id,
      firstDay: "2026-06-16",
      lastDay: "2026-06-16",
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-06-01",
  );
  if (!requested.ok) throw new Error(requested.failure);
});

describe("a Worker's Missing days", () => {
  it("are the Working days gone since the Required date, less Time off, with no record", async () => {
    expect(await data.missingDays(inigo.id, now)).toEqual([
      "2026-06-15",
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
    ]);
  });

  it("lose a day once it's recorded or marked Not worked", async () => {
    for (const day of [
      { date: "2026-06-17", stretches: [{ start: "09:00", end: "17:00" }] },
      { date: "2026-06-18", notWorked: true },
    ]) {
      const saved = await data.saveDay(
        {
          workerId: inigo.id,
          date: day.date,
          stretches: day.stretches ?? [],
          notWorked: day.notWorked ?? false,
          version: 0,
        },
        now,
      );
      if (!saved.ok) throw new Error(saved.failure);
    }

    expect(await data.missingDays(inigo.id, now)).toEqual([
      "2026-06-15",
      "2026-06-19",
    ]);
  });

  it("are none for a Worker Time doesn't hold", async () => {
    expect(await data.missingDays("01JZZZZZZZZZZZZZZZZZZZZZZZ", now)).toEqual(
      [],
    );
  });
});

describe("a Worker's Missing days, by their Legal Entity's calendar", () => {
  // Iceland, which no seeded Worker shares: a Worker in a Legal Entity's
  // Pay group and an Account, each with its own dates (ADR 0082).
  const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
  const stamp = {
    archived: false,
    version: 1,
    updatedAt: "2026-06-01T10:00:00.000Z",
    updatedBy: by,
  };
  let events = 0;
  const event = (source: string, detailType: string, detail: object) =>
    receive(
      db,
      {
        source,
        detailType,
        detail: {
          id: `01KH0000000000000000000E${String((events += 1)).padStart(2, "0")}`,
          by,
          ...detail,
        },
      } as Parameters<typeof receive>[1],
      "2026-06-01",
    );

  const legalEntity: LegalEntityRecord = {
    id: "01KH0000000000000000000L01",
    legalName: "Reykjavik Payroll ehf",
    country: "IS",
    region: null,
    registrationNumber: null,
    accountId: null,
    // Tuesday closes; Wednesday, a Holiday, is worked.
    closures: [{ date: "2026-06-16", name: "Summer shutdown" }],
    workedHolidays: [{ date: "2026-06-17" }],
    ...stamp,
  };
  const payGroup: PayGroupRecord = {
    id: "01KH0000000000000000000P01",
    name: "Monthly",
    legalEntityId: legalEntity.id,
    ...stamp,
  };
  const account: AccountRecord = {
    id: "01KH0000000000000000000A01",
    name: "Northwind Traders",
    ownerEmail: "owner@northwind.test",
    country: "IS",
    region: null,
    plan: "Team",
    status: "Active",
    customerSince: "2021-03-14",
    seats: 3,
    members: [],
    // The Account's own dates, which Working days no longer take.
    closures: [{ date: "2026-06-18", name: "Account closure" }],
    workedHolidays: [],
    ...stamp,
  };
  const worker: WorkerRecord = {
    id: "01KH0000000000000000000W01",
    name: "Ada Lovelace",
    role: "Engineer",
    location: "Reykjavik",
    status: "Active",
    email: "ada@example.com",
    country: "IS",
    region: null,
    startDate: "2020-01-06",
    accountId: account.id,
    payGroupId: payGroup.id,
    ...stamp,
  };

  beforeAll(async () => {
    const policies = createPoliciesData(db, alice, memoryPublisher());
    const added = await policies.addPolicy({
      country: "IS",
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error("Iceland's Policy was refused");
    const set = await policies.setTimesheet(added.value.id, {
      state: "required",
      from: "2026-06-15",
    });
    if (!set.ok) throw new Error("Iceland's Timesheet was refused");
    await event("poc.holidays", "Holidays changed", {
      country: "IS",
      year: 2026,
      version: 1,
      holidays: [
        { name: "Icelandic National Day", date: "2026-06-17", regions: [] },
      ],
    });
    await event("poc.entities", "Legal Entity added", { legalEntity });
    await event("poc.entities", "Pay group added", { payGroup });
    await event("poc.account", "Account added", { account });
    await event("poc.worker", "Worker added", { worker });
  });

  it("never include a day on its Closure, and include its Worked Holiday when unrecorded", async () => {
    expect(await data.missingDays(worker.id, now)).toEqual([
      "2026-06-15",
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
    ]);
  });

  it("show the Timesheet's days as its calendar has them", async () => {
    const days = await data.days(worker.id, "2026-06-16", "2026-06-18");

    expect(days.map(({ date, day }) => ({ date, day }))).toEqual([
      {
        date: "2026-06-16",
        day: { kind: "closure", name: "Summer shutdown" },
      },
      {
        date: "2026-06-17",
        day: { kind: "working", workedHoliday: "Icelandic National Day" },
      },
      { date: "2026-06-18", day: { kind: "working" } },
    ]);
  });
});
