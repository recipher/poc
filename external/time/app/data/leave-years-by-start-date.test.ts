// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { balanceLineText } from "../lib/balance-text.ts";
import { earnedBy } from "../lib/balances.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type WaitingPeriod,
} from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import { type Steps, stepsFromRule } from "../lib/steps.ts";
import { requestsToDecideOf } from "../lib/requests-to-decide.server.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { leaveYearFixtures } from "../test/leave-year-fixtures.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Leave years by each Worker's Start date (ADR 0104) with Steps (ADR 0105),
// as Austria and South Korea have them, from the Start date on, and Japan
// from 6 months after it, with a Waiting period as long.

const { db, alice, policies, time, hired, asking } = await leaveYearFixtures();
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const acme = seededAccount("Acme Construction");
const byStart: LeaveYear = { from: "startDate", months: 0 };

let typeId: string;

/** Adds the Policy at a layer, with its Leave year, and Annual leave if given. */
async function policyAt(
  country: Country,
  accountId: string | null,
  leaveYear: LeaveYear,
  annual?: Pick<
    PerLeaveYear,
    "allowance" | "waitingPeriod" | "accrual" | "schedulingRules"
  > & {
    steps: Steps;
  },
) {
  const added = await policies.addPolicy({ country, region: null, accountId });
  if (!added.ok) throw new Error(`${country}'s Policy was refused`);
  const { id } = added.value;
  await policies.setLeaveYear(id, leaveYear);
  if (!annual) return;
  const set = await policies.setPolicyType(
    id,
    typeId,
    {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", carryOver: noCarryOver, ...annual },
    },
    setUpDay,
  );
  if (!set.ok) throw new Error(`${country}'s Annual leave was refused`);
}

/** What their page shows on `today` of their Leave year named `year`. */
async function shownIn(workerId: string, year: number, today = "2026-06-15") {
  const found = (await timeOff.workerPolicy(workerId))!;
  const read = await readWorkerYear(
    { time, timeOff, policies },
    found,
    year,
    today,
  );
  const [balance] = read!.view.balances.filter((one) => one.year === year);
  return { view: read!.view, balance: balance! };
}

/** What the card of `worker`'s request says on `today` it leaves, and its notes. */
async function cardOf(
  worker: Awaited<ReturnType<typeof hired>>,
  [firstDay, lastDay]: [string, string],
  today: string,
) {
  const asked = await asking(worker, typeId, firstDay, lastDay);
  if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
  const found = (await timeOff.workerPolicy(worker.id))!;
  const read = await readWorkerYear(
    { time, timeOff, policies },
    found,
    2026,
    today,
  );
  const [request] = await requestsToDecideOf(
    contextOf(time, { policies, timeOff, today }),
    { ...read!, leaveYears: found.leaveYears },
  );
  const { left, notes } = request!.approving;
  return { left, notes };
}

/** Their Leave year named `year`, and what they have of Annual leave in it. */
async function inYear(workerId: string, year: number) {
  const { bounds, entitlement } = (await shownIn(workerId, year)).balance;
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
  await policyAt(
    "JP",
    null,
    { from: "startDate", months: 6 },
    {
      allowance: 10,
      waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
      steps: {
        countFrom: "reachedIn",
        list: [
          { months: 18, allowance: 11 },
          { months: 30, allowance: 12 },
          { months: 42, allowance: 14 },
          { months: 54, allowance: 16 },
          { months: 66, allowance: 18 },
          { months: 78, allowance: 20 },
        ],
      },
      schedulingRules: [
        {
          id: "01KH0000000000000000000R01",
          kind: "requirement",
          length: { amount: 5, unit: "days" },
        },
      ],
    },
  );
});

/** A Step none of these Workers reaches. */
const later: Steps = {
  countFrom: "reachedIn",
  list: [{ months: 600, allowance: 40 }],
};

describe("Austria's Leave year, from the Start date", () => {
  it("gives 30 days from the first day, and 36 from the 25th anniversary", async () => {
    const { id: lena } = await hired("2002-01-15", { country: "AT" });
    expect(await inYear(lena, 2002)).toEqual(["2002-01-15", "2003-01-14", 30]);
    expect(await inYear(lena, 2026)).toEqual(["2026-01-15", "2027-01-14", 30]);
    expect(await inYear(lena, 2027)).toEqual(["2027-01-15", "2028-01-14", 36]);
  });

  it("goes by the Start date whatever service came before it, which only the Step counts", async () => {
    const { id: paul } = await hired("2026-09-01", {
      country: "AT",
      serviceDate: "2002-03-01",
    });
    expect(await inYear(paul, 2026)).toEqual(["2026-09-01", "2027-08-31", 36]);
  });
});

describe("A request's card", () => {
  it("says there's none yet in a part year that gives nothing, and when there will be", async () => {
    const kenji = await hired("2026-04-01", { country: "JP" });

    expect(
      await cardOf(kenji, ["2026-08-03", "2026-08-04"], "2026-06-15"),
    ).toEqual({
      left: ["Left: None yet → 2 days over"],
      notes: ["No Annual leave until 1 Oct 2026, when 10 days are theirs."],
    });
  });

  it("says the Step still to come its Leave year rests on", async () => {
    const jisoo = await hired("2023-11-06", { country: "KR" });
    const days: [string, string] = ["2026-11-09", "2026-11-10"];

    expect(await cardOf(jisoo, days, "2026-06-15")).toEqual({
      left: ["Left: 16 days → 14 days"],
      notes: [
        "The Leave year to 5 Nov 2027 has 16 days throughout, for the 3 years’ service reached on 6 Nov 2026.",
      ],
    });
  });
});

describe("South Korea's Leave year, from the Start date", () => {
  it("gives 15 days, 16 from the 3rd anniversary, then 1 more every 2 years up to 25", async () => {
    const { id: jisoo } = await hired("2023-05-08", { country: "KR" });
    const days = [];
    for (const year of [2023, 2025, 2026, 2027, 2028, 2042, 2044, 2050]) {
      days.push((await inYear(jisoo, year))[2]);
    }
    expect(days).toEqual([15, 15, 16, 16, 17, 24, 25, 25]);
    expect(await inYear(jisoo, 2026)).toEqual(["2026-05-08", "2027-05-07", 16]);
  });
});

describe("Japan's Leave year, 6 months after the Start date", () => {
  it("gives nothing in the first part year, 10 days on the day the next begins, then its Steps to 20", async () => {
    const { id: kenji } = await hired("2026-04-01", { country: "JP" });
    const years = [];
    for (let year = 2025; year <= 2033; year++) {
      years.push(await inYear(kenji, year));
    }
    expect(years.slice(0, 3)).toEqual([
      ["2025-10-01", "2026-09-30", 0],
      ["2026-10-01", "2027-09-30", 10],
      ["2027-10-01", "2028-09-30", 11],
    ]);
    expect(years.map(([, , days]) => days)).toEqual([
      0, 10, 11, 12, 14, 16, 18, 20, 20,
    ]);
  });

  it("says when the first days are theirs and how many, to the day before, and has them all that day", async () => {
    const { id: kenji } = await hired("2026-04-01", { country: "JP" });
    for (const today of ["2026-02-01", "2026-04-01", "2026-09-30"]) {
      const { balance } = await shownIn(kenji, 2025, today);
      expect(balance.noneYet).toEqual({ from: "2026-10-01", days: 10 });
      expect(balance.left).toBe(0);
      expect(earnedBy(balance, "2026-09-30")).toBe(0);
    }
    const { balance } = await shownIn(kenji, 2026, "2026-10-01");
    expect(balance.noneYet).toBeUndefined();
    expect(earnedBy(balance, "2026-10-01")).toBe(10);
    expect(balance.left).toBe(10);
    // Over, the part year isn't waiting for anything.
    const over = await shownIn(kenji, 2025, "2026-10-01");
    expect(over.balance.noneYet).toBeUndefined();
  });

  it("starts on the last day of February from a Start date of 31 August, the wait ending the day before", async () => {
    const { id: haru } = await hired("2026-08-31", { country: "JP" });
    expect(await inYear(haru, 2026)).toEqual(["2026-02-28", "2027-02-27", 0]);
    expect(await inYear(haru, 2027)).toEqual(["2027-02-28", "2028-02-28", 10]);
    // 1 year 6 months on 29 February 2028, 2 years 6 months on the 28th.
    expect(await inYear(haru, 2028)).toEqual(["2028-02-29", "2029-02-27", 11]);
    expect(await inYear(haru, 2029)).toEqual(["2029-02-28", "2030-02-27", 12]);
    const { balance } = await shownIn(haru, 2026, "2027-02-27");
    expect(balance.noneYet).toEqual({ from: "2027-02-28", days: 10 });
    expect(earnedBy(balance, "2027-02-27")).toBe(0);
    const { balance: next } = await shownIn(haru, 2027, "2027-02-28");
    expect(earnedBy(next, "2027-02-28")).toBe(10);
  });

  it("has no Requirement in that part year, and the whole of it in the next", async () => {
    const { id: kenji } = await hired("2026-04-01", { country: "JP" });
    const required = async (year: number, today: string) =>
      (await shownIn(kenji, year, today)).view.requirements.map(
        ({ line }) => line,
      );
    expect(await required(2025, "2026-06-15")).toEqual([]);
    expect(await required(2026, "2026-10-01")).toEqual([
      "5 days in one go: not yet booked",
    ]);
  });

  it("says nothing is to come to one leaving before it is", async () => {
    const { id: mei } = await hired("2026-04-01", {
      country: "JP",
      leavingDate: "2026-08-31",
    });
    const { balance } = await shownIn(mei, 2025);
    expect(balance.entitlement.days).toBe(0);
    expect(balance.noneYet).toBeUndefined();
  });
});

describe("A part year that gives nothing", () => {
  const waiting = (length: number): WaitingPeriod => ({
    length,
    unit: "months",
    variant: "nothingUntilEnd",
  });

  it("waits into the next Leave year where the Waiting period does, for that year's share", async () => {
    await policyAt(
      "KZ",
      null,
      { from: "startDate", months: 3 },
      { allowance: 10, waitingPeriod: waiting(6), steps: later },
    );
    const { id: aida } = await hired("2026-04-01", { country: "KZ" });
    const { balance } = await shownIn(aida, 2025);
    // From 1 October, 273 of 365 days: 7.48, rounded up to 7.5.
    expect(balance.noneYet).toEqual({ from: "2026-10-01", days: 7.5 });
    // Whose own Balance has them, waiting still, not none.
    const { balance: next } = await shownIn(aida, 2026, "2026-08-01");
    expect([next.entitlement.days, next.noneYet]).toEqual([7.5, undefined]);
  });

  it("is said on a fixed Leave year too, and that they're earned monthly on Accrual", async () => {
    await policyAt(
      "UZ",
      null,
      { day: 1, month: 1 },
      {
        allowance: 12,
        waitingPeriod: waiting(3),
        accrual: "monthly",
        steps: later,
      },
    );
    const { id: lola } = await hired("2026-10-01", { country: "UZ" });
    const { balance } = await shownIn(lola, 2026, "2026-11-01");
    expect(balance.noneYet).toEqual({
      from: "2027-01-01",
      days: 12,
      earnedMonthly: true,
    });
  });

  it("is said to one yet to start, from their first day, or the end of a Waiting period from it", async () => {
    const before = "2026-06-15";
    const { id: lena } = await hired("2026-07-10", { country: "AT" });
    const { balance } = await shownIn(lena, 2025, before);
    expect(balance.bounds.end).toBe("2026-07-09");
    expect(balance.noneYet).toEqual({ from: "2026-07-10", days: 30 });
    expect(balanceLineText(balance)).toBe(
      "Annual leave: None yet, 30 days from 10 Jul 2026",
    );
    // With a year of their own before it, their Leave year holds their start.
    const { id: kenji } = await hired("2027-01-10", { country: "JP" });
    expect((await shownIn(kenji, 2025, before)).balance.noneYet).toEqual({
      from: "2027-07-10",
      days: 10,
    });
    const { id: gone } = await hired("2027-01-10", {
      country: "JP",
      leavingDate: "2027-03-01",
    });
    expect((await shownIn(gone, 2025, before)).balance.noneYet).toBeUndefined();
  });

  it("isn't one where an Adjustment gives them days", async () => {
    const { id: yui } = await hired("2026-04-01", { country: "JP" });
    const made = await createEntitlementsData(
      db,
      alice,
      memoryPublisher(),
    ).addAdjustment(
      { workerId: yui, typeId, days: 2, reason: "Agreed", leaveYear: "this" },
      "2026-06-15",
    );
    expect(made.ok).toBe(true);
    const { balance } = await shownIn(yui, 2025);
    expect([balance.left, balance.noneYet]).toEqual([2, undefined]);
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
      await hired("2020-07-10", { country: "AT", accountId: acme }),
      await hired("2020-07-10", { country: "CZ", accountId: acme }),
    ];
    expect(await inYear(common.id, 2026)).toEqual([
      "2026-01-01",
      "2026-12-31",
      30,
    ]);
    expect(await inYear(own.id, 2026)).toEqual([
      "2026-07-10",
      "2027-07-09",
      25,
    ]);
  });
});
