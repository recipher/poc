// @vitest-environment node
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { fixedAllowanceOf } from "../lib/arrivals.ts";
import type { DayCount } from "../lib/day-counts.ts";
import {
  type Counting,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";

// A Region Policy (ADR 0121) that sets Types in calendar days (ADR 0119)
// otherwise than its Country's: a Worker there has the Region's Scheduling
// rules, Day count and amounts, and one with no Region the Country's. In
// Tonga, which Time holds no Holidays for.

const { owner, policies, approver, time, aWorker, added } =
  await toolFixtures();
const today = "2026-06-15";
const region = "TO-04";

const every: DayCount = { days: "every" };
const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

const settings = (counting: Counting): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting,
});
const annual = (allowance: number, inOneGo: number, dayCount: DayCount) =>
  settings({
    per: "leaveYear",
    unit: "calendarDays",
    allowance,
    dayCount,
    carryOver: noCarryOver,
    schedulingRules: [
      {
        kind: "requirement",
        id: `01JREQUIREMENT00000000RQ${inOneGo}`,
        length: { amount: inOneGo, unit: "days" },
      },
      { kind: "shortestBlock", length: { amount: 1, unit: "weeks" } },
    ],
  });
const birth = (allowance: number, dayCount: DayCount) =>
  settings({
    per: "arrival",
    unit: "calendarDays",
    allowance,
    dayCount,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
    mostBlocks: null,
  });
const wedding = (allowance: number, dayCount: DayCount) =>
  settings({
    per: "occasion",
    unit: "calendarDays",
    dayCount,
    proRate: false,
    gives: { allowance, deadline: null, mostBlocks: null },
  });

const types = { annual: "", birth: "", wedding: "" };
let there: Worker;
let elsewhere: Worker;

beforeAll(async () => {
  const country = await policies.addPolicy({
    country: "TO",
    region: null,
    accountId: null,
  });
  const tongatapu = await policies.addPolicy({
    country: "TO",
    region,
    accountId: null,
  });
  if (!country.ok || !tongatapu.ok) throw new Error("A Policy was refused");
  for (const [key, ofCountry, ofRegion] of [
    ["annual", annual(28, 14, every), annual(24, 12, exceptSundays)],
    ["birth", birth(10, every), birth(20, exceptSundays)],
    ["wedding", wedding(3, every), wedding(8, exceptSundays)],
  ] as const) {
    const type = await policies.addType({ name: `A ${key}`, family: "leave" });
    if (!type.ok) throw new Error(`${key} was refused`);
    types[key] = type.value.id;
    for (const [policy, to] of [
      [country, ofCountry],
      [tongatapu, ofRegion],
    ] as const) {
      expect(
        await policies.setPolicyType(policy.value.id, type.value.id, to, today),
      ).toMatchObject({ ok: true });
    }
  }
  there = await aWorker();
  elsewhere = await aWorker();
  await sql`update worker_copies set region = ${region} where id = ${there.id}`.execute(
    owner,
  );
});

/** What 2026's page says of `worker`'s Annual leave: its amount and its rules. */
async function annualOf(worker: Worker) {
  const { view } = await workerYearOf(
    contextOf(time, { policies, timeOff: approver, today }),
    new Request("http://time.test/my-time-off/2026"),
    { workerId: worker.id, year: "2026", path: "/my-time-off" },
  );
  const lines = (of: readonly { typeId: string; line: string }[]) =>
    of.filter(({ typeId }) => typeId === types.annual).map(({ line }) => line);
  return {
    days: view.balances.find(({ type }) => type.id === types.annual)
      ?.entitlement.days,
    requirements: lines(view.requirements),
    brokenLimits: lines(view.brokenLimits),
  };
}

describe("a Region Policy's Types in calendar days, for a Worker there", () => {
  it("judge a Block by the Region's Scheduling rules and Day count, not the Country's", async () => {
    expect(await annualOf(there)).toEqual({
      days: 24,
      requirements: ["12 calendar days in one go: not yet booked"],
      brokenLimits: [],
    });
    expect(await annualOf(elsewhere)).toEqual({
      days: 28,
      requirements: ["14 calendar days in one go: not yet booked"],
      brokenLimits: [],
    });

    // Monday to Saturday twice, over one Sunday: 12 days of the Region's
    // and 13 of the Country's.
    const span = { firstDay: "2026-08-03", lastDay: "2026-08-15" };
    // Monday to Saturday: a week where Sundays aren't counted.
    const week = { firstDay: "2026-09-07", lastDay: "2026-09-12" };
    const days = [];
    for (const worker of [there, elsewhere]) {
      for (const dates of [span, week]) {
        const { days: counted } = await added(
          worker,
          { typeId: types.annual, ...dates },
          today,
        );
        days.push(counted);
      }
    }

    expect(days).toEqual([12, 6, 13, 6]);
    expect(await annualOf(there)).toMatchObject({
      requirements: ["12 calendar days in one go: booked, 3–15 Aug"],
      brokenLimits: [],
    });
    expect(await annualOf(elsewhere)).toMatchObject({
      requirements: ["14 calendar days in one go: not yet booked"],
      brokenLimits: [
        expect.stringMatching(
          /^7–12 Sep is 6 days in one Block, less than 1 week/,
        ),
      ],
    });
  });

  // Friday 2 to Monday 5 October 2026.
  const longWeekend = { firstDay: "2026-10-02", lastDay: "2026-10-05" };

  it("fix the Region's amount and Day count on an Arrival", async () => {
    const found = [];
    for (const worker of [there, elsewhere]) {
      const { days } = await added(
        worker,
        {
          typeId: types.birth,
          ...longWeekend,
          newArrival: {
            kind: "birth",
            children: 1,
            expectedDate: "2026-10-01",
          },
        },
        today,
      );
      const [arrival] = await approver.arrivals(worker.id, today);
      const fixed = arrival!.types.find(
        ({ typeId }) => typeId === types.birth,
      )!;
      found.push([
        days,
        fixedAllowanceOf(fixed, arrival!.children),
        fixed.setting.dayCount,
      ]);
    }

    expect(found).toEqual([
      [3, 20, exceptSundays],
      // Every day, which is kept as none said.
      [4, 10, undefined],
    ]);
  });

  it("fix the Region's amount and Day count on an Occasion", async () => {
    const found = [];
    for (const worker of [there, elsewhere]) {
      const { days } = await added(
        worker,
        {
          typeId: types.wedding,
          firstDay: "2026-11-06",
          lastDay: "2026-11-09",
          newOccasion: { date: "2026-11-05" },
        },
        today,
      );
      const occasion = (await approver.occasions(worker.id, today)).find(
        ({ typeId }) => typeId === types.wedding,
      )!;
      found.push([days, occasion.setting.gives, occasion.setting.dayCount]);
    }

    const gives = (allowance: number) =>
      expect.objectContaining({ allowance }) as unknown;
    expect(found).toEqual([
      [3, gives(8), exceptSundays],
      [4, gives(3), undefined],
    ]);
  });
});
