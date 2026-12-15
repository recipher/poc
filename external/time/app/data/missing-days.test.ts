// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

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
  const added = await policies.addPolicy("ES", null);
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
  await policies.setPolicyType(defaultId, leave.value.id, {
    approval: true,
    backdating: "unlimited",
    allowance: 25,
    carryOver: noCarryOver,
  });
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
