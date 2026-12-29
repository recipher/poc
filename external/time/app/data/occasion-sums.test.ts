// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { beyondEarnedOf } from "../lib/balance-rows.ts";
import {
  noCarryOver,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies.ts";
import { entitlementsSearchOf } from "../lib/search.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { entitlementsPageData } from "./entitlements-page.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { previewPatternChange } from "./working-pattern-preview.server.ts";

// What Time off for an Occasion does to everything that adds up counted
// days (ADR 0103): no Balance, Limit or Carry-over counts it, but it
// protects days, by the Working days inside its weeks, and pauses Accrual.
// Each case takes its own Worker, in Tonga, Monday to Friday, with no
// Holidays held.

const team = await toolFixtures();
const { db, owner, policies, approver, time } = team;
const today = "2027-01-11";
const newOccasion = { date: "2026-04-23" };

const perOccasion = (
  setting: Partial<OccasionSetting>,
  approval = true,
): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: null, deadline: null, mostBlocks: null },
    ...setting,
  },
});

let annual: { id: string };
let annualHours: { id: string };
let accrued: { id: string };
let caring: { id: string };
let marriage: { id: string };
let injury: { id: string };
let hourly: { id: string };
let parental: { id: string };

/** Records Time off for `worker`, failing the case if refused. */
async function records(
  worker: Worker,
  typeId: string,
  firstDay: string,
  lastDay: string,
  more: Partial<NewTimeOff> = {},
) {
  const added = await approver.addTimeOff(
    {
      workerId: worker.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
      ...more,
    },
    today,
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

const carryOverOf = async (worker: Worker, typeId: string) =>
  (await readCarryOvers(db, [worker.id])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === "2026-12-31",
  )!;
/** What each Type covered in the Worker's Carry-over of Annual leave. */
const coveredFor = async (worker: Worker) =>
  Object.fromEntries(
    ((await carryOverOf(worker, annual.id)).parts ?? []).map(
      ({ protectorName, covered }) => [protectorName, covered],
    ),
  );

async function yearOf(worker: Worker, year = 2026, on = today) {
  const found = await approver.workerPolicy(worker.id);
  const read = await readWorkerYear(
    { time, timeOff: approver, policies },
    found!,
    year,
    on,
  );
  return read!.view;
}

const made: Record<"weeks" | "days" | "open" | "paused" | "later", Worker> =
  {} as never;

beforeAll(async () => {
  caring = await team.offered(
    "Caring leave",
    "leave",
    perOccasion({ unit: "weeks" }),
  );
  marriage = await team.offered(
    "Marriage leave",
    "leave",
    perOccasion({
      unit: "calendarDays",
      gives: { allowance: 15, deadline: null, mostBlocks: null },
    }),
  );
  injury = await team.offered("Injury", "absence", perOccasion({}, false));
  hourly = await team.offered(
    "Hourly leave",
    "leave",
    perOccasion({ unit: "hours" }),
  );
  parental = await team.offered("Parental leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "arrival",
      unit: "weeks",
      allowance: 52,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
      mostBlocks: null,
    },
  });
  annual = await team.offered("Annual leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      allowance: 25,
      carryOver: {
        tiers: [{ cap: 5, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [caring, marriage, injury, hourly, parental].map(
          ({ id }) => ({
            typeId: id,
            expiryMonths: 12,
          }),
        ),
      },
    },
  });
  annualHours = await team.offered("Annual hours", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      unit: "hours",
      allowance: 200 * 60,
      carryOver: {
        tiers: noCarryOver.tiers,
        deficitCarries: false,
        protectedBy: [{ typeId: marriage.id, expiryMonths: 12 }],
      },
    },
  });
  accrued = await team.offered("Accrued leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: {
      per: "leaveYear",
      allowance: 25,
      carryOver: {
        tiers: [{ cap: 25, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      },
      accrual: "monthly",
      pausedBy: [caring.id, marriage.id],
    },
  });
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );

  for (const key of ["weeks", "days", "open", "paused", "later"] as const) {
    made[key] = await team.aWorker();
  }
  // Over 4 weeks: 28 calendar days, 20 Working days.
  await records(made.weeks, caring.id, "2026-11-02", "2026-11-29", {
    newOccasion,
  });
  await records(made.days, injury.id, "2026-09-07", "2026-09-09", {
    newOccasion,
    endsMorning: true,
  });
  await records(made.days, hourly.id, "2026-09-14", "2026-09-15", {
    newOccasion,
  });
  await records(made.paused, caring.id, "2026-06-01", "2026-06-30", {
    newOccasion,
  });
  // Open since Monday 21 December: 9 Working days to the year's end, which
  // no row holds until something writes it.
  await approver.addOpenAbsence(
    {
      workerId: made.open.id,
      typeId: injury.id,
      firstDay: "2026-12-21",
      startsAfternoon: false,
      newOccasion,
    },
    "2026-12-21",
    { recording: true },
  );
  await makeCarryOvers(db, "2027-01-05");
});

describe("Protected days", () => {
  it("are covered by the Working days inside leave in weeks, not its calendar days", async () => {
    expect(await coveredFor(made.weeks)).toMatchObject({ "Caring leave": 20 });
  });

  it("are covered by the Working days inside leave in calendar days, or their hours, and fixed again when it changes after the year ended", async () => {
    const worker = await team.aWorker();
    // Friday 9 to Friday 23 October: 15 calendar days, 11 Working days.
    const { id } = await records(
      worker,
      marriage.id,
      "2026-10-09",
      "2026-10-23",
      { newOccasion },
    );
    await makeCarryOvers(db, "2027-01-05");
    const inHours = async () =>
      ((await carryOverOf(worker, annualHours.id)).parts ?? []).map(
        ({ covered }) => covered,
      );

    expect(await coveredFor(worker)).toMatchObject({ "Marriage leave": 11 });
    expect(await inHours()).toEqual([11 * 8 * 60]);

    // To Sunday 18 October: 10 calendar days, 6 Working days.
    const changed = await approver.correctTimeOff(
      {
        id,
        workerId: worker.id,
        firstDay: "2026-10-09",
        lastDay: "2026-10-18",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(changed.ok).toBe(true);
    expect(await coveredFor(worker)).toMatchObject({ "Marriage leave": 6 });
    expect(await inHours()).toEqual([6 * 8 * 60]);
  });

  it("are covered by leave in days and in hours, Half days as halves", async () => {
    expect(await coveredFor(made.days)).toMatchObject({
      Injury: 2.5,
      "Hourly leave": 2,
    });
  });

  it("are covered by Open Absence's days so far", async () => {
    expect(await coveredFor(made.open)).toMatchObject({ Injury: 9 });
  });

  it("are fixed again when leave in weeks is recorded after the year ended", async () => {
    expect(await coveredFor(made.later)).toMatchObject({ "Caring leave": 0 });

    await records(made.later, caring.id, "2026-10-05", "2026-10-11", {
      newOccasion,
    });

    expect(await coveredFor(made.later)).toMatchObject({ "Caring leave": 5 });
  });
});

describe("the year's end, as Entitlements forecasts it", () => {
  const november = "2027-11-15";
  const forecastFor = async (worker: Worker) => {
    const page = await entitlementsPageData(
      createEntitlementsData(db, team.alice, memoryPublisher()),
      policies,
      entitlementsSearchOf(`?q=${worker.name}`),
      november,
      (id, years) => time.workingCalendarInput(id, years),
    );
    return page.rows[0]!.entitlements.find(({ type }) => type.id === annual.id)!
      .forecast;
  };

  it("protects the Working days inside leave for an Occasion and for an Arrival, as the Worker's own page does", async () => {
    const worker = await team.aWorker();
    expect(await forecastFor(worker)).toMatchObject({ carried: 5, lapse: 20 });
    // 14 calendar days, 10 Working days.
    await records(worker, caring.id, "2027-02-01", "2027-02-14", {
      newOccasion,
    });
    // Half a day more, in days.
    await records(worker, injury.id, "2027-03-01", "2027-03-01", {
      newOccasion,
      endsMorning: true,
    });
    // 7 calendar days, 5 Working days.
    await records(worker, parental.id, "2027-04-05", "2027-04-11", {
      newArrival: { kind: "birth", expectedDate: "2027-04-05", children: 1 },
    });

    const forecast = await forecastFor(worker);

    expect(forecast).toMatchObject({ carried: 5, protected: 15.5, lapse: 4.5 });
    const { balances } = await yearOf(worker, 2027, november);
    expect(
      balances.find(({ type, year }) => type.id === annual.id && year === 2027)!
        .yearEnd,
    ).toEqual(forecast);
  });
});

describe("Accrual", () => {
  it("is paused by every one of the calendar days", async () => {
    const worker = await team.aWorker();
    await records(worker, marriage.id, "2027-06-04", "2027-06-18", {
      newOccasion,
    });

    const { balances } = await yearOf(worker, 2027);

    const { entitlement } = balances.find(
      ({ type, year }) => type.id === accrued.id && year === 2027,
    )!;
    expect(entitlement).toMatchObject({ paused: { days: 15 } });
  });

  it("is paused by leave for an Occasion", async () => {
    // 25 − 25/12 = 22.92, rounded up to 23.
    expect(await carryOverOf(made.paused, accrued.id)).toMatchObject({
      leftOver: 23,
    });
  });
});

describe("a Leave year's Balances", () => {
  it("never move because of it", async () => {
    const [worker, untouched] = [await team.aWorker(), await team.aWorker()];
    await records(worker, injury.id, "2027-02-01", "2027-02-03", {
      newOccasion,
    });
    await records(worker, hourly.id, "2027-02-08", "2027-02-09", {
      newOccasion,
    });

    const [its, plain] = [
      await yearOf(worker, 2027),
      await yearOf(untouched, 2027),
    ];
    expect(its.balances).toEqual(plain.balances);
    expect(new Set(its.balances.map(({ type }) => type.name))).toEqual(
      new Set(["Annual leave", "Annual hours", "Accrued leave"]),
    );
    expect(its.occasions).toHaveLength(2);
  });

  it("nor when its Type counts per Leave year from then on, nor is it held to that Type's Limits or what's earned", async () => {
    const turned = await team.offered(
      "Turned leave",
      "leave",
      perOccasion({}, true),
    );
    const worker = await team.aWorker();
    await team.added(
      worker,
      {
        typeId: turned.id,
        firstDay: "2027-02-01",
        lastDay: "2027-02-26",
        newOccasion,
      },
      today,
    );
    const { id } = await policies.defaultPolicy();
    const set = await policies.setPolicyType(
      id,
      turned.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 12,
          carryOver: noCarryOver,
          accrual: "monthly",
          pausedBy: [],
          schedulingRules: [
            { kind: "mostInOneBlock", length: { amount: 5, unit: "days" } },
          ],
        },
      },
      setUpDay,
    );
    expect(set.ok).toBe(true);
    // Counted by the Type as it is now, and running up to the other.
    const now = await team.added(
      worker,
      { typeId: turned.id, firstDay: "2027-01-18", lastDay: "2027-01-29" },
      today,
    );

    const view = await yearOf(worker, 2027);
    const balance = view.balances.find(
      ({ type, year }) => type.id === turned.id && year === 2027,
    )!;
    expect(balance).toMatchObject({ taken: 0, booked: 0, awaiting: 10 });

    expect(view.timeOff).toHaveLength(2);
    expect(
      beyondEarnedOf(balance, view.timeOff, today).map(({ id }) => id),
    ).toEqual([now.id]);
    expect(view.brokenLimits.map(({ timeOffIds }) => timeOffIds)).toEqual([
      [now.id],
    ]);
  });
});

describe("a Rolling period", () => {
  it("holds none of it once its Type counts so, Open Absence's days included, only what's taken since", async () => {
    const turned = await team.offered(
      "Turned absence",
      "absence",
      perOccasion({}, false),
    );
    const worker = await team.aWorker();
    await records(worker, turned.id, "2026-12-01", "2026-12-04", {
      newOccasion,
    });
    // Written up to 8 January, so today's days are worked out when read.
    const opened = await approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: turned.id,
        firstDay: "2027-01-06",
        startsAfternoon: false,
        newOccasion,
      },
      "2027-01-08",
      { recording: true },
    );
    expect(opened.ok).toBe(true);
    const { id } = await policies.defaultPolicy();
    const set = await policies.setPolicyType(
      id,
      turned.id,
      {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "rolling",
          unit: "days",
          allowance: 5,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: false,
        },
      },
      setUpDay,
    );
    expect(set.ok).toBe(true);
    await records(worker, turned.id, "2026-12-14", "2026-12-14");

    const cardOf = async (on: string) =>
      (await yearOf(worker, 2027, on)).rollingCards.find(
        ({ typeId }) => typeId === turned.id,
      )!;
    // The 14th alone, today and a week on, as the open one grows.
    for (const on of [today, "2027-01-18"]) {
      expect(await cardOf(on)).toMatchObject({
        taken: 1,
        booked: 0,
        awaiting: 0,
        left: 4,
      });
    }
    // Which still count for what they're for: 4 days, and 4 open so far.
    expect(
      (await approver.occasions(worker.id, today)).map(({ taken, booked }) => [
        taken,
        booked,
      ]),
    ).toEqual([
      [4, 0],
      [3, 1],
    ]);
  });
});

describe("the preview of a Working pattern", () => {
  it("moves leave in days, not leave in weeks, no Balance of theirs, and gives nothing of what either is for", async () => {
    const worker = await team.aWorker();
    await records(worker, injury.id, "2027-02-01", "2027-02-05", {
      newOccasion,
    });
    await records(worker, caring.id, "2027-02-08", "2027-02-14", {
      newOccasion,
    });

    // Fridays off.
    const effect = await previewPatternChange(
      db,
      {
        intent: "add",
        workerId: worker.id,
        from: "2027-01-18",
        weeks: 1,
        minutes: [480, 480, 480, 480, 0, 0, 0],
      },
      today,
    );

    if (!effect.ok) throw new Error(`Refused: ${JSON.stringify(effect)}`);
    const { timeOff, balances } = effect.value;
    expect(timeOff).toMatchObject([
      {
        typeName: "Injury",
        unit: "days",
        before: { days: 5 },
        after: { days: 4 },
      },
    ]);
    expect(
      balances.filter(({ typeId }) => [injury.id, caring.id].includes(typeId)),
    ).toEqual([]);
    expect(JSON.stringify(effect.value)).not.toMatch(/occasion|2026-04-23/i);
  });
});

describe("days outside employment", () => {
  it("never add a Type's calendar days to the Working days it counted before", async () => {
    const before = await team.offered("Changed leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    });
    const worker = await team.aWorker();
    await records(worker, before.id, "2027-02-08", "2027-02-09");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      before.id,
      perOccasion({ unit: "calendarDays" }),
      setUpDay,
    );
    await records(worker, before.id, "2027-02-12", "2027-02-14", {
      newOccasion,
    });
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2027-02-05" })
      .where("id", "=", worker.id)
      .execute();

    const { outside } = await yearOf(worker, 2027);

    expect(JSON.stringify(outside)).toMatch(
      /2 days of .*Changed leave and 3 calendar days of .*Changed leave/,
    );
  });

  it("name leave for an Occasion, in its unit", async () => {
    const worker = await team.aWorker();
    await records(worker, caring.id, "2027-02-08", "2027-02-14", {
      newOccasion,
    });
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2027-02-11" })
      .where("id", "=", worker.id)
      .execute();

    const { outside } = await yearOf(worker, 2027);

    // Friday 12 to Sunday 14 February.
    expect(JSON.stringify(outside)).toMatch(/3 (calendar )?days/);
  });
});
