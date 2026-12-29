// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { requirementNotYetBookedDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { DayCount } from "../lib/day-counts.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies.ts";
import type { SchedulingRule } from "../lib/scheduling.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { createPoliciesData } from "./policies.server.ts";
import { remindRequirements } from "./requirement-reminders.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// Scheduling rules of a Type in calendar days (ADR 0119), as Russia's 14
// calendar days in one go: set in a Policy, judged on a Worker's Time off by
// the days charged, and told of when still to book.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const today = "2026-06-15";

const fourteenInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "01JREQUIREMENT0000000000RU",
  length: { amount: 14, unit: "days" },
};
const aWeekAtLeast: SchedulingRule = {
  kind: "shortestBlock",
  length: { amount: 1, unit: "weeks" },
};

/** 28 calendar days a Leave year, by `dayCount`, under `schedulingRules`. */
const twentyEight = (
  schedulingRules: SchedulingRule[],
  dayCount?: DayCount,
): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    allowance: 28,
    carryOver: noCarryOver,
    ...(dayCount && { dayCount }),
    schedulingRules,
  },
});

async function offered(name: string, settings: TypeSettings) {
  const type = await policies.addType({ name, family: "leave" });
  if (!type.ok) throw new Error(`${name} was refused`);
  const { id } = await policies.defaultPolicy();
  const set = await policies.setPolicyType(id, type.value.id, settings, today);
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  return type.value.id;
}

describe("Scheduling rules of a Type in calendar days in a Policy", () => {
  it("are set and read, even in the unit it inherits", async () => {
    const settings = twentyEight([fourteenInOneGo, aWeekAtLeast]);
    const typeId = await offered("Ruled leave", settings);
    expect((await policies.defaultPolicy()).entries[typeId]).toEqual(settings);

    const russia = await policies.addPolicy({
      country: "RU",
      region: null,
      accountId: null,
    });
    if (!russia.ok) throw new Error("Russia was refused");
    const inherits: TypeSettings = {
      ...settings,
      counting: {
        per: "leaveYear",
        allowance: 30,
        carryOver: noCarryOver,
        schedulingRules: [fourteenInOneGo],
      },
    };
    expect(
      await policies.setPolicyType(russia.value.id, typeId, inherits, today),
    ).toMatchObject({ ok: true });
    expect(
      (
        await policies.policyAt({
          country: "RU",
          region: null,
          accountId: null,
        })
      )?.entries[typeId],
    ).toEqual(inherits);
  });
});

/** Every kind of rule there is, each of `days` days, notice whole. */
const everyKind = (days: number): SchedulingRule[] => [
  { ...fourteenInOneGo, length: { amount: days, unit: "days" } },
  {
    kind: "total",
    id: "01JREQUIREMENT0000000000TT",
    length: { amount: days, unit: "days" },
  },
  { kind: "shortestBlock", length: { amount: days, unit: "days" } },
  { kind: "mostInOneBlock", length: { amount: days, unit: "days" } },
  { kind: "notice", length: { amount: 2, unit: "weeks" } },
];
/** The lengths of the rules the Policy at `country`, or the Default, has for `typeId`. */
async function lengthsIn(typeId: string, country?: "BE" | "NL") {
  const policy = country
    ? await policies.policyAt({ country, region: null, accountId: null })
    : await policies.defaultPolicy();
  const entry = policy!.entries[typeId];
  if (!entry || entry === "withdrawn" || entry.counting.per !== "leaveYear") {
    throw new Error("It doesn't count per Leave year");
  }
  return entry.counting.schedulingRules!.map(({ length }) => length.amount);
}
/** `settings` in Working days, or with its unit left to the layers above. */
const inUnit = (
  settings: TypeSettings,
  unit: "days" | undefined,
): TypeSettings => {
  const counting = { ...(settings.counting as PerLeaveYear) };
  delete counting.unit;
  return { ...settings, counting: { ...counting, ...(unit && { unit }) } };
};

describe("half days in the Scheduling rules of a Type saved in calendar days", () => {
  it("round up where they're the least there may be, and down where they're the most", async () => {
    const typeId = await offered("Halves", twentyEight(everyKind(2.5)));
    expect(await lengthsIn(typeId)).toEqual([3, 3, 3, 2, 2]);
  });

  it("never round the most in one Block to none", async () => {
    const typeId = await offered("Half at most", twentyEight(everyKind(0.5)));
    expect(await lengthsIn(typeId)).toEqual([1, 1, 1, 1, 2]);
  });

  it("stay in Working days, and round as the Type switches into calendar days", async () => {
    const halves = twentyEight(everyKind(2.5));
    const typeId = await offered("Switches", inUnit(halves, "days"));
    expect(await lengthsIn(typeId)).toEqual([2.5, 2.5, 2.5, 2.5, 2]);

    const { id } = await policies.defaultPolicy();
    expect(
      await policies.setPolicyType(id, typeId, halves, today),
    ).toMatchObject({ ok: true });
    expect(await lengthsIn(typeId)).toEqual([3, 3, 3, 2, 2]);
  });

  it("round where the unit is left to a layer above in calendar days", async () => {
    const halves = twentyEight(everyKind(2.5));
    const typeId = await offered("Inherits", halves);
    const belgium = await policies.addPolicy({
      country: "BE",
      region: null,
      accountId: null,
    });
    if (!belgium.ok) throw new Error("Belgium was refused");
    await policies.setPolicyType(
      belgium.value.id,
      typeId,
      inUnit(halves, undefined),
      today,
    );
    expect(await lengthsIn(typeId, "BE")).toEqual([3, 3, 3, 2, 2]);
  });

  // A Policy with rules has an Allowance too, and no switch leaves that in
  // another unit (ADR 0086), so none leaves its rules in one either.
  it("aren't rewritten below a layer that would switch later, which is refused", async () => {
    const halves = twentyEight(everyKind(2.5));
    const typeId = await offered("Switches above", inUnit(halves, "days"));
    const dutch = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!dutch.ok) throw new Error("The Netherlands was refused");
    await policies.setPolicyType(
      dutch.value.id,
      typeId,
      inUnit(halves, undefined),
      today,
    );
    const { id } = await policies.defaultPolicy();

    expect(
      await policies.setPolicyType(id, typeId, halves, today),
    ).toMatchObject({ ok: false, failure: "unitInherited" });
    expect(await lengthsIn(typeId)).toEqual([2.5, 2.5, 2.5, 2.5, 2]);
    expect(await lengthsIn(typeId, "NL")).toEqual([2.5, 2.5, 2.5, 2.5, 2]);
  });
});

describe("a Worker's Time off of a Type in calendar days under Scheduling rules", () => {
  // Sione, in Tonga, which Time holds no Holidays for: Monday to Friday.
  const sione = seededWorkers.find(({ name }) => name === "Sione Taufa")!;
  let every = "";
  let exceptSundays = "";

  beforeAll(async () => {
    const rules = [fourteenInOneGo, aWeekAtLeast];
    every = await offered("Leave of every day", twentyEight(rules));
    exceptSundays = await offered(
      "Leave but Sundays",
      twentyEight(rules, { days: "exceptHolidaysAndRestDay", restDay: 7 }),
    );
  });

  const added = async (typeId: string, firstDay: string, lastDay: string) => {
    const result = await timeOff.addTimeOff(
      {
        workerId: sione.id,
        typeId,
        firstDay,
        lastDay,
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  };

  /** What 2026's page says of `typeId`'s rules. */
  const said = async (typeId: string) => {
    const { view } = await workerYearOf(
      contextOf(createTimeData(db), { policies, timeOff, today }),
      new Request("http://time.test/my-time-off/2026"),
      { workerId: sione.id, year: "2026", path: "/my-time-off" },
    );
    const lines = (of: readonly { typeId: string; line: string }[]) =>
      of.filter((one) => one.typeId === typeId).map(({ line }) => line);
    return {
      requirements: lines(view.requirements),
      brokenLimits: lines(view.brokenLimits),
    };
  };

  it("is reminded of by the last day 14 of the days it counts could start", async () => {
    await remindRequirements(db, "2026-12-10");

    const rows = await db
      .selectFrom("outbox")
      .select("detail")
      .where("detailType", "=", "Requirement not yet booked")
      .execute();
    const lastStarts = new Map(
      rows
        .map(({ detail }) => requirementNotYetBookedDetail.parse(detail))
        .filter(({ workerId }) => workerId === sione.id)
        .map(({ typeId, lastStart }) => [typeId, lastStart]),
    );
    // Thursday 31 December back 14 days; or back 14 without the Sundays, 27
    // and 20.
    expect(lastStarts.get(every)).toBe("2026-12-18");
    expect(lastStarts.get(exceptSundays)).toBe("2026-12-16");
  });

  it("meets 14 days by the weekends entered, not by two weeks of Mondays to Fridays", async () => {
    await added(every, "2026-07-06", "2026-07-10");
    await added(every, "2026-07-13", "2026-07-17");
    expect(await said(every)).toEqual({
      requirements: ["14 calendar days in one go: not yet booked"],
      brokenLimits: [],
    });

    await added(every, "2026-08-03", "2026-08-16");
    expect(await said(every)).toEqual({
      requirements: ["14 calendar days in one go: booked, 3–16 Aug"],
      brokenLimits: [],
    });
  });

  it("takes a week as six days where the rest day isn't counted, and seven where it is", async () => {
    await added(exceptSundays, "2026-09-07", "2026-09-12");
    expect((await said(exceptSundays)).brokenLimits).toEqual([]);

    await added(every, "2026-09-14", "2026-09-19");
    expect((await said(every)).brokenLimits).toEqual([
      expect.stringMatching(
        /^14–19 Sep is 6 days in one Block, less than 1 week/,
      ),
    ]);
  });
});
