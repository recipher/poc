// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { type LeaveYear, noCarryOver } from "../lib/policies.ts";
import { type Steps, stepsFromRule } from "../lib/steps.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// Leave years by each Worker's Start date (ADR 0104) with Steps (ADR 0105),
// as Austria and South Korea have them, from the hire date on.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const time = createTimeData(db);
const acme = seededAccount("Acme Construction");
const byStart: LeaveYear = { from: "startDate", months: 0 };

let typeId: string;

/** Adds the Policy at a layer, with its Leave year, and Annual leave if given. */
async function policyAt(
  country: Country,
  accountId: string | null,
  leaveYear: LeaveYear,
  annual?: { allowance: number; steps: Steps },
) {
  const added = await policies.addPolicy(country, accountId);
  if (!added.ok) throw new Error(`${country}'s Policy was refused`);
  const { id } = added.value;
  await policies.setLeaveYear(id, leaveYear);
  if (!annual) return;
  await policies.setPolicyType(id, typeId, {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", carryOver: noCarryOver, ...annual },
  });
}

let workers = 0;
/** A new Worker in `country`, by a Worker added Event. */
async function hired(
  country: Country,
  startDate: string,
  more: Partial<WorkerRecord> = {},
) {
  workers += 1;
  const number = String(workers).padStart(3, "0");
  const worker: WorkerRecord = {
    id: `01KH00000000000000000BS${number}`,
    name: `Hired ${number}`,
    role: "Engineer",
    location: "Capital",
    status: "Active",
    email: `hired-${number}@example.com`,
    country,
    region: null,
    startDate,
    accountId: null,
    payGroupId: null,
    archived: false,
    version: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
    updatedBy: alice,
    ...more,
  };
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker added",
      detail: {
        id: `01KH000000000000000BSE${number}`,
        by: alice,
        worker,
      },
    },
    "2026-01-01",
  );
  return worker.id;
}

/** Their Leave year named `year`, and what they have of Annual leave in it. */
async function inYear(workerId: string, year: number) {
  const found = (await timeOff.workerPolicy(workerId))!;
  const read = await readWorkerYear(
    { time, timeOff, policies },
    found,
    year,
    "2026-06-15",
  );
  const [balance] = read!.view.balances.filter((one) => one.year === year);
  const { bounds, entitlement } = balance!;
  return [bounds.start, bounds.end, entitlement.days];
}

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  typeId = added.value.id;
  await policyAt("AT", null, byStart, {
    allowance: 30,
    steps: { countFrom: "reachedIn", list: [{ months: 300, allowance: 36 }] },
  });
  await policyAt("KR", null, byStart, {
    allowance: 15,
    steps: {
      countFrom: "reachedIn",
      list: stepsFromRule(15, {
        more: 1,
        everyYears: 2,
        fromYears: 3,
        upTo: 25,
      }),
    },
  });
});

describe("Austria's Leave year, from the hire date", () => {
  it("gives 30 days from the first day, and 36 from the 25th anniversary", async () => {
    const lena = await hired("AT", "2002-01-15");
    expect(await inYear(lena, 2002)).toEqual(["2002-01-15", "2003-01-14", 30]);
    expect(await inYear(lena, 2026)).toEqual(["2026-01-15", "2027-01-14", 30]);
    expect(await inYear(lena, 2027)).toEqual(["2027-01-15", "2028-01-14", 36]);
  });

  it("goes by the hire date whatever service came before it, which only the Step counts", async () => {
    const paul = await hired("AT", "2026-09-01", { serviceDate: "2002-03-01" });
    expect(await inYear(paul, 2026)).toEqual(["2026-09-01", "2027-08-31", 36]);
  });
});

describe("South Korea's Leave year, from the hire date", () => {
  it("gives 15 days, 16 from the 3rd anniversary, then 1 more every 2 years up to 25", async () => {
    const jisoo = await hired("KR", "2023-05-08");
    const days = [];
    for (const year of [2023, 2025, 2026, 2027, 2028, 2042, 2044, 2050]) {
      days.push((await inYear(jisoo, year))[2]);
    }
    expect(days).toEqual([15, 15, 16, 16, 17, 24, 25, 25]);
    expect(await inYear(jisoo, 2026)).toEqual(["2026-05-08", "2027-05-07", 16]);
  });
});

describe("An Account Policy with the other kind of Leave year from its Country's", () => {
  it("keeps one common date under a Country that goes by the Start date, or the other way", async () => {
    await policyAt("AT", acme, { day: 1, month: 1 });
    await policyAt(
      "CZ",
      null,
      { day: 1, month: 4 },
      {
        allowance: 20,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 60, allowance: 25 }],
        },
      },
    );
    await policyAt("CZ", acme, byStart);
    const [common, own] = [
      await hired("AT", "2020-07-10", { accountId: acme }),
      await hired("CZ", "2020-07-10", { accountId: acme }),
    ];
    expect(await inYear(common, 2026)).toEqual([
      "2026-01-01",
      "2026-12-31",
      30,
    ]);
    expect(await inYear(own, 2026)).toEqual(["2026-07-10", "2027-07-09", 25]);
  });
});
