// @vitest-environment node
import { newId } from "@poc/db";
import type { WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { adoptable } from "../lib/country-templates/adopting.ts";
import { templateFor } from "../lib/country-templates/index.ts";
import { addDays } from "../lib/days.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import { leaveYearPolicies } from "../test/leave-year-policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { policySetupInput } from "./policy-input.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// The Country templates whose Annual leave is earned in one Leave year and
// taken in the next (ADR 0125), adopted, with what a Worker then has. What's
// expected is worked out from each Country's law, not from its template.

const { db, owner, policies, entitlements, received } = await leaveYearPolicies(
  { startDate: "2027-01-01", allowance: 0 },
);
await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(owner);
const timeOff = createTimeOffData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const adopted = new Set<Country>();

/**
 * A Worker in `country`, on its template, employed as `dates` say. Added just
 * before what's asked of them, as the days asked of another may be later, and
 * would end this one's Leave years too.
 */
async function worker(
  country: Country,
  dates: Partial<
    Pick<WorkerRecord, "startDate" | "serviceDate" | "leavingDate">
  >,
) {
  if (!adopted.has(country)) {
    const { setup } = adoptable(
      templateFor(country)!,
      await policies.listTypes(),
      newId,
    );
    const added = await policies.addPolicyWith(
      { country, region: null, accountId: null },
      policySetupInput.parse(JSON.stringify(setup)),
      "2026-12-30",
    );
    if (!added.ok) throw new Error(`${country}: ${JSON.stringify(added)}`);
    adopted.add(country);
  }
  return (await received(country, dates)).id;
}

const typeNamed = async (name: string) =>
  (await policies.listTypes()).find((type) => type.name === name)!.id;

/** Their Annual leave on `on`, in the Leave year that holds `day`, that day's own where not given. */
async function annualLeave(workerId: string, on: string, day = on) {
  await makeCarryOvers(db, on);
  const figures = await leaveYearFigures(db, [workerId], {
    today: on,
    years: ({ leaveYears }) => [leaveYearHolding(leaveYears, day)],
  });
  return figures
    .get(workerId)!
    .years[0]!.balances.find(({ type }) => type.name === "Annual leave")!;
}

/** What they can take on `on`, and what they've earned by then for the next Leave year. */
async function has(workerId: string, on: string) {
  const { left, forNextYear } = await annualLeave(workerId, on);
  return { left, earned: forNextYear?.earned ?? 0 };
}

async function off(
  workerId: string,
  name: string,
  firstDay: string,
  lastDay: string,
) {
  const added = await timeOff.addTimeOff(
    {
      workerId,
      typeId: await typeNamed(name),
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    lastDay,
    { recording: { roles: asWorkforceManager } },
  );
  if (!added.ok) throw new Error(JSON.stringify(added));
}

it("Belgium: a calendar year's 20 days are taken in the next, and lapse as it ends", async () => {
  const joiner = await worker("BE", { startDate: "2027-07-01" });

  expect(await has(joiner, "2027-07-01")).toEqual({ left: 0, earned: 0 });
  // 6 months of 20 days a year is 10. By the day it's 184 of 365, to the half.
  expect(await has(joiner, "2027-12-31")).toEqual({ left: 0, earned: 10.5 });
  expect(await has(joiner, "2028-01-01")).toEqual({ left: 10.5, earned: 0 });
  expect(await has(joiner, "2028-12-31")).toEqual({ left: 10.5, earned: 20 });
  expect(await has(joiner, "2029-01-01")).toEqual({ left: 20, earned: 0 });
});

it("Belgium: leave missed through a year's illness is kept for 24 months more", async () => {
  const ill = await worker("BE", { startDate: "2027-01-01" });
  await makeCarryOvers(db, "2028-01-01");
  await off(ill, "Sickness", "2028-01-03", "2028-12-29");

  // 2027's 20, beside what 2028 earned.
  expect(await has(ill, "2029-01-01")).toMatchObject({ left: 40 });
  // 2027's are still there beside 2029's.
  expect(await has(ill, "2030-12-31")).toMatchObject({ left: 40 });
  expect(await has(ill, "2031-01-01")).toMatchObject({ left: 20 });
});

it("Belgium: a joiner has the leave they earned with an earlier employer, by an Adjustment for each year's", async () => {
  const joiner = await worker("BE", { startDate: "2027-09-01" });
  // 20 days for 2026, of which they took 12 there, and 8 months of 2027:
  // 13.33 days, of which part of a day under a half is dropped.
  const add = async (days: number, leaveYear: "this" | "next") =>
    entitlements.addAdjustment(
      {
        workerId: joiner,
        typeId: await typeNamed("Annual leave"),
        days,
        reason: "Earned with an earlier employer",
        leaveYear,
      },
      "2027-09-01",
    );
  expect(await add(8, "this")).toMatchObject({ ok: true });
  expect(await add(13, "next")).toMatchObject({ ok: true });

  expect(await has(joiner, "2027-09-01")).toEqual({ left: 8, earned: 0 });
  await off(joiner, "Annual leave", "2027-12-06", "2027-12-15");
  expect(await has(joiner, "2028-01-01")).toMatchObject({ left: 20 });
});

it("Finland: 2.5 weekdays a month from April are taken from the next April, and winter leave until May", async () => {
  const joiner = await worker("FI", { startDate: "2027-10-01" });

  expect(await has(joiner, "2028-03-31")).toEqual({ left: 0, earned: 15 });
  expect(await has(joiner, "2028-04-01")).toEqual({ left: 15, earned: 0 });
  expect(await has(joiner, "2029-03-31")).toEqual({ left: 15, earned: 30 });
  // The law has winter leave given before the next season starts on 2 May.
  expect(await has(joiner, "2029-04-30")).toMatchObject({ left: 45 });
  expect(await has(joiner, "2029-05-01")).toMatchObject({ left: 30 });
});

it("Finland: leave missed through a year's illness is kept past April, for 24 months more", async () => {
  const ill = await worker("FI", { startDate: "2027-04-01" });
  await makeCarryOvers(db, "2028-04-01");
  await off(ill, "Sickness", "2028-04-01", "2029-03-31");

  // By § 26 it can be taken until 31 December 2029: 2027's 30, beside 2028's.
  expect(await has(ill, "2029-04-30")).toMatchObject({ left: 60 });
  expect(await has(ill, "2029-05-01")).toMatchObject({ left: 60 });
  expect((await annualLeave(ill, "2029-05-01")).entitlement).toMatchObject({
    lapse: 0,
    carryOvers: [
      {
        days: 30,
        parts: [
          { protectorName: "Sickness", useBy: "2031-03-31", days: 30 },
          { protectorName: "Maternity leave", days: 0 },
          { protectorName: "Paternity leave", days: 0 },
        ],
      },
    ],
  });
});

it("Finland: ill for two weeks of the Leave year, only as many days are kept, and the rest lapse in April", async () => {
  const ill = await worker("FI", { startDate: "2027-04-01" });
  await makeCarryOvers(db, "2028-04-01");
  // Two weeks, counted Monday to Saturday as leave is, are 12 days.
  await off(ill, "Sickness", "2028-10-02", "2028-10-14");

  expect(await has(ill, "2029-04-30")).toMatchObject({ left: 60 });
  expect(await has(ill, "2029-05-01")).toMatchObject({ left: 42 });
});

it("Iceland: 2 days a month from May are taken from the next May, and lapse in April", async () => {
  const joiner = await worker("IS", { startDate: "2027-11-01" });

  expect(await has(joiner, "2028-04-30")).toEqual({ left: 0, earned: 12 });
  expect(await has(joiner, "2028-05-01")).toEqual({ left: 12, earned: 0 });
  expect(await has(joiner, "2029-04-30")).toEqual({ left: 12, earned: 24 });
  expect(await has(joiner, "2029-05-01")).toEqual({ left: 24, earned: 0 });
});

it("Iceland: leave missed through a year's illness can still be taken after it", async () => {
  const ill = await worker("IS", { startDate: "2027-05-01" });
  await makeCarryOvers(db, "2028-05-01");
  await off(ill, "Sickness", "2028-05-01", "2029-04-30");

  expect(await has(ill, "2029-05-01")).toMatchObject({ left: 48 });
  expect(await has(ill, "2030-05-01")).toMatchObject({ left: 48 });
});

it("Suriname: each calendar year served gives 12, 14, 16, then 18 days, taken in the next and never lost", async () => {
  const joiner = await worker("SR", { startDate: "2027-07-01" });

  // A day for each full month is 6. By the day it's 184 of 365, to the whole.
  expect(await has(joiner, "2027-12-31")).toEqual({ left: 0, earned: 7 });
  expect(await has(joiner, "2028-12-31")).toEqual({ left: 7, earned: 12 });
  expect(await has(joiner, "2029-12-31")).toEqual({ left: 19, earned: 14 });

  const settled = await worker("SR", { startDate: "2027-01-01" });
  expect(await has(settled, "2027-12-31")).toEqual({ left: 0, earned: 12 });
  expect(await has(settled, "2028-12-31")).toEqual({ left: 12, earned: 14 });
  expect(await has(settled, "2029-12-31")).toEqual({ left: 26, earned: 16 });
  expect(await has(settled, "2030-12-31")).toEqual({ left: 42, earned: 18 });
  expect(await has(settled, "2031-12-31")).toEqual({ left: 60, earned: 18 });
});

it("Uruguay: a calendar year's 20 days are taken in the next, and the day for five years in the one after they're reached", async () => {
  const joiner = await worker("UY", { startDate: "2027-07-01" });

  // 6 months at 1.66 is 10. By the day it's 184 of 365, to the whole.
  expect(await has(joiner, "2027-12-31")).toEqual({ left: 0, earned: 11 });
  expect(await has(joiner, "2028-12-31")).toEqual({ left: 11, earned: 20 });
  expect(await has(joiner, "2029-01-01")).toEqual({ left: 31, earned: 0 });

  const fiveYears = await worker("UY", {
    startDate: "2027-01-01",
    serviceDate: "2022-05-10",
  });
  expect(await has(fiveYears, "2027-12-31")).toEqual({ left: 0, earned: 21 });
  expect(await has(fiveYears, "2028-01-01")).toEqual({ left: 21, earned: 0 });
});

it("Monaco: 2.5 weekdays a month from May are taken from the next May", async () => {
  const joiner = await worker("MC", { startDate: "2027-11-01" });

  expect(await has(joiner, "2028-04-30")).toEqual({ left: 0, earned: 15 });
  expect(await has(joiner, "2028-05-01")).toEqual({ left: 15, earned: 0 });
  expect(await has(joiner, "2029-04-30")).toEqual({ left: 15, earned: 30 });
  expect(await has(joiner, "2029-05-01")).toEqual({ left: 30, earned: 0 });
});

// By art. 5, service is counted as the year for earning the leave ends.
it.each([
  ["on 15 March, before", "2008-03-15", 32],
  ["on 15 May, after", "2008-05-15", 30],
])(
  "Monaco: 20 years' service reached %s the year's end gives the 2 days more in the next, or a year later",
  async (_, serviceDate, days) => {
    const veteran = await worker("MC", {
      startDate: "2027-05-01",
      serviceDate,
    });

    expect(await has(veteran, "2028-05-01")).toMatchObject({ left: days });
    expect(await has(veteran, "2029-05-01")).toMatchObject({ left: 32 });
  },
);

it("Monaco: a mother's day for a child under 16 on 30 April is taken from the 1 May after it", async () => {
  const mother = await worker("MC", { startDate: "2027-05-01" });
  // Born on 10 June 2012, so 15 on 30 April 2028 and 16 on the next.
  const added = await entitlements.addYearlyAddition(
    {
      workerId: mother,
      typeId: await typeNamed("Annual leave"),
      country: "MC",
      unit: "calendarDays",
      amount: 1,
      firstYearStart: "2027-05-01",
      lastYearStart: "2027-05-01",
      reason: "A child under 16",
    },
    "2027-05-01",
  );
  expect(added).toMatchObject({ ok: true });

  expect(await has(mother, "2028-04-30")).toEqual({ left: 0, earned: 31 });
  expect(await has(mother, "2028-05-01")).toMatchObject({ left: 31 });
  expect(await has(mother, "2029-05-01")).toMatchObject({ left: 30 });
});

// A year and a half's service: the whole of the first year's leave, untaken,
// and the half earned since, to the half day or the whole one.
it.each([
  ["BE", "2027-01-01", "2028-06-30", 20, 10],
  ["FI", "2027-04-01", "2028-09-30", 30, 16],
  ["IS", "2027-05-01", "2028-10-31", 24, 12.5],
  ["MC", "2027-05-01", "2028-10-31", 30, 16],
  ["SR", "2027-01-01", "2028-06-30", 12, 7],
  ["UY", "2027-01-01", "2028-06-30", 20, 10],
] as const)(
  "%s: someone who leaves has both years' leave on their Leaving date, and not before",
  async (country, startDate, leavingDate, lastYears, thisYears) => {
    const leaver = await worker(country, { startDate, leavingDate });

    expect(await has(leaver, addDays(leavingDate, -1))).toMatchObject({
      left: lastYears,
    });
    expect(await has(leaver, leavingDate)).toMatchObject({
      left: lastYears + thisYears,
    });
  },
);

// Last year's days, still untaken, beside what the last year earned (ADR 0073).
it.each([
  ["BE", "2027-01-01", "2028-12-31", 40, ["2029-01-01", "2029-06-30"]],
  ["FI", "2026-04-01", "2028-04-15", 62, ["2028-05-01", "2028-12-01"]],
] as const)(
  "%s: someone who left keeps the days they had, though their use-by date passes after",
  async (country, startDate, leavingDate, days, later) => {
    const leaver = await worker(country, { startDate, leavingDate });
    // Years end one after another, as the daily job finds them.
    for (const on of ["2027-04-01", "2028-01-01", "2028-04-01"]) {
      await makeCarryOvers(db, on);
    }

    for (const on of [leavingDate, ...later]) {
      expect(await annualLeave(leaver, on, leavingDate)).toMatchObject({
        left: days,
      });
    }
  },
);
