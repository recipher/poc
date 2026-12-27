// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import {
  leaveYearAfter,
  leaveYearBefore,
  leaveYearHolding,
  leaveYearsNamed,
} from "../lib/leave-year.ts";
import type {
  CarryOverRule,
  PerLeaveYear,
  TypeSettings,
} from "../lib/policies.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { countQueries } from "../test/count-queries.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { effectivePolicies } from "./effective-policies.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import {
  type FiguresAsked,
  leaveYearFigures,
  type WorkerFacts,
} from "./leave-year-figures.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Workers' Balances on Monday 15 November 2027, with six weeks of the Leave
// year to go. It runs from 1 January under the Default Policy: 25 days of
// Annual leave on monthly Accrual paused by Parental leave, 5 of them carried
// for 3 months, protected by Parental leave and Injury, and 200 hours of
// Flexi hours upfront. Carry-overs out of 2026 were made on 5 January 2027.
// Everyone is in Tonga, Monday to Friday, with no Holidays held, unless said.

const team = await toolFixtures();
const { db, owner, alice, policies, approver, time } = team;
const today = "2027-11-15";

let annual: { id: string };
let flexi: { id: string };
let sickness: { id: string };
let injury: { id: string };
let parental: { id: string };

/** Two days of Annual leave taken, and one asked for. */
let taking: Worker;
/** Sick since Monday 8 November, with no end yet. */
let resting: Worker;
/** Off with an Injury since 8 November, with no end yet. */
let injured: Worker;
/** Parental leave all June, in 2026 and in 2027. */
let parent: Worker;
/** In England, where Holidays float into Annual leave. */
let floating: Worker;
/** Three days a week from July, with an Adjustment. */
let patterned: Worker;
/** Leaves on 10 December. */
let leaver: Worker;
/** Archived, as Workers may be with Time off of theirs kept. */
let archived: Worker;
/**
 * In Japan, started on 1 March 2027, where nothing is theirs for 24 months:
 * Parental leave all April 2029, after it.
 */
let waiting: Worker;
/** Two with all of it: Carry-overs, Parental leave, and an Injury with no end. */
let busy: Worker[];

const rule = (protectedBy: readonly string[] = [], cap = 5): CarryOverRule => ({
  tiers: [{ cap, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: protectedBy.map((typeId) => ({ typeId, expiryMonths: 12 })),
});
const perLeaveYear = (
  counting: Omit<PerLeaveYear, "per" | "carryOver"> & Partial<PerLeaveYear>,
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "leaveYear", carryOver: rule(), ...counting },
});
/** Annual leave as the Default Policy has it. */
const annualSettings = () =>
  perLeaveYear({
    allowance: 25,
    accrual: "monthly",
    pausedBy: [parental.id],
    carryOver: rule([parental.id, injury.id]),
  });

/** Adds a Country Policy, setting its Annual leave where given. */
async function countryPolicy(country: "GB" | "JP", settings?: TypeSettings) {
  const added = await policies.addPolicy(country, null);
  if (!added.ok) throw new Error(`${country} was refused`);
  const { id } = added.value;
  if (settings) {
    const set = await policies.setPolicyType(id, annual.id, settings);
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }
  return id;
}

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
}

/** Reports Open Absence of `worker` from 8 November. */
async function opens(worker: Worker, typeId: string, date?: string) {
  const added = await approver.addOpenAbsence(
    {
      workerId: worker.id,
      typeId,
      firstDay: "2027-11-08",
      startsAfternoon: false,
      ...(date && { newOccasion: { date } }),
    },
    "2027-11-08",
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

const born = (expectedDate: string) => ({
  newArrival: { kind: "birth" as const, children: 1, expectedDate },
});

/** A Worker of the case's own, their Copy as `more` has it. */
async function aWorker(
  more: Partial<{
    country: "GB" | "JP";
    region: string;
    startDate: string;
    leavingDate: string;
    archived: boolean;
  }> = {},
): Promise<Worker> {
  const worker = await team.aWorker();
  if (Object.keys(more).length > 0) {
    await owner
      .updateTable("workerCopies")
      .set(more)
      .where("id", "=", worker.id)
      .execute();
  }
  return worker;
}

beforeAll(async () => {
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
  sickness = await team.offered("Sickness", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: { per: "none" },
  });
  injury = await team.offered("Injury", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: {
      per: "occasion",
      unit: "calendarDays",
      proRate: false,
      gives: { allowance: null, deadline: null, mostBlocks: null },
    },
  });
  annual = await team.offered("Annual leave", "leave", annualSettings());
  flexi = await team.offered(
    "Flexi hours",
    "leave",
    perLeaveYear({
      unit: "hours",
      allowance: 200 * 60,
      carryOver: rule([], 40 * 60),
    }),
  );
  const gb = await countryPolicy("GB");
  await policies.setHolidays(
    gb,
    { kind: "floating", typeId: annual.id },
    today,
  );
  await countryPolicy(
    "JP",
    perLeaveYear({
      allowance: 12,
      accrual: "monthly",
      pausedBy: [parental.id],
      waitingPeriod: {
        length: 24,
        unit: "months",
        variant: "nothingUntilEnd",
      },
    }),
  );
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );

  taking = await aWorker();
  resting = await aWorker();
  injured = await aWorker();
  parent = await aWorker();
  floating = await aWorker({ country: "GB", region: "GB-ENG" });
  patterned = await aWorker();
  leaver = await aWorker({ leavingDate: "2027-12-10" });
  archived = await aWorker();
  waiting = await aWorker({ country: "JP", startDate: "2027-03-01" });

  busy = [await aWorker(), await aWorker()];

  await records(
    parent,
    parental.id,
    "2026-06-01",
    "2026-06-30",
    born("2026-06-10"),
  );
  await makeCarryOvers(db, "2027-01-05");

  await records(taking, annual.id, "2027-06-07", "2027-06-08");
  await records(taking, flexi.id, "2027-06-09", "2027-06-09");
  await team.added(
    taking,
    { typeId: annual.id, firstDay: "2027-12-06", lastDay: "2027-12-06" },
    today,
  );
  await records(
    parent,
    parental.id,
    "2027-06-01",
    "2027-06-30",
    born("2027-06-10"),
  );
  await records(parent, annual.id, "2027-02-01", "2027-02-02");
  await records(floating, annual.id, "2027-08-02", "2027-08-03");
  await records(leaver, annual.id, "2027-08-02", "2027-08-03");
  await records(archived, annual.id, "2027-08-02", "2027-08-03");
  await records(
    waiting,
    parental.id,
    "2029-04-01",
    "2029-04-30",
    born("2029-04-10"),
  );
  for (const worker of busy) {
    await records(
      worker,
      parental.id,
      "2027-06-01",
      "2027-06-30",
      born("2027-06-10"),
    );
    await opens(worker, injury.id, "2027-11-06");
  }
  await opens(resting, sickness.id);
  await opens(injured, injury.id, "2027-11-06");
  const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
  const added = await patterns.addPattern(
    {
      workerId: patterned.id,
      from: "2027-07-01",
      weeks: 1,
      minutes: [480, 480, 480, 0, 0, 0, 0],
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  const adjusted = await createEntitlementsData(
    db,
    alice,
    memoryPublisher(),
  ).addAdjustment(
    {
      workerId: patterned.id,
      typeId: annual.id,
      days: 2,
      reason: "Worked a Holiday",
      leaveYear: "this",
    },
    today,
  );
  if (!adjusted.ok) throw new Error(`Refused: ${JSON.stringify(adjusted)}`);
  await team.archived(archived);
});

const everyone = () => [
  taking,
  resting,
  injured,
  parent,
  floating,
  patterned,
  leaver,
  archived,
  waiting,
  ...busy,
];
const idsOf = (workers: readonly Worker[]) => workers.map(({ id }) => id);

/** The Leave year holding `day` alone. */
const holding =
  (day: string) =>
  ({ leaveYears }: WorkerFacts) => [leaveYearHolding(leaveYears, day)];

/** The figures of `worker` alone, in the Leave years asked for. */
const figuresOf = async (worker: Worker, asked: Partial<FiguresAsked> = {}) =>
  (await leaveYearFigures(db, [worker.id], { today, ...asked })).get(
    worker.id,
  )!;

/** Their Balance of Annual leave in the first Leave year asked for. */
const annualOf = async (...of: Parameters<typeof figuresOf>) =>
  (await figuresOf(...of)).years[0]!.balances.find(
    ({ type }) => type.id === annual.id,
  )!;

describe("Leave-year figures of many Workers", () => {
  const around = ({ leaveYears }: WorkerFacts) => {
    const { bounds } = leaveYearHolding(leaveYears, today);
    return [
      leaveYearBefore(leaveYears, bounds),
      leaveYearHolding(leaveYears, today),
      leaveYearAfter(leaveYears, bounds),
    ];
  };

  it("gives each what they'd have alone, whoever is asked beside them", async () => {
    const together = await leaveYearFigures(db, idsOf(everyone()), {
      today,
      years: around,
    });

    expect([...together.keys()].sort()).toEqual(idsOf(everyone()).sort());
    for (const worker of everyone()) {
      expect(together.get(worker.id)).toEqual(
        await figuresOf(worker, { years: around }),
      );
    }
  });

  it("takes no more queries for many than for one, Open Absence, leave in weeks and closed years included", async () => {
    const counted = async (workers: readonly Worker[]) =>
      (
        await countQueries(db, (on) =>
          leaveYearFigures(on, idsOf(workers), { today, years: around }),
        )
      ).queries;
    expect(await counted([taking, patterned, leaver, archived])).toBe(
      await counted([taking]),
    );
    expect(await counted([...busy, injured, resting, parent, taking])).toBe(
      await counted([busy[0]!]),
    );
  });

  it("leaves out a Worker Time doesn't hold, and takes no Workers", async () => {
    const unknown = "01KH0000000000000000WK9999";
    const figures = await leaveYearFigures(db, [unknown, "x", taking.id], {
      today,
    });

    expect([...figures.keys()]).toEqual([taking.id]);
    expect(await leaveYearFigures(db, [], { today })).toEqual(new Map());
  });

  it("reads a transaction's own writes, which no other reader sees", async () => {
    const rolledBack = new Error("Rolled back");
    let within;
    await expect(
      db.transaction().execute(async (trx) => {
        await trx
          .updateTable("workerCopies")
          .set({ leavingDate: "2027-06-30" })
          .where("id", "=", taking.id)
          .execute();
        within = (await leaveYearFigures(trx, [taking.id], { today })).get(
          taking.id,
        );
        throw rolledBack;
      }),
    ).rejects.toBe(rolledBack);

    expect(within).toMatchObject({
      worker: { leavingDate: "2027-06-30" },
      years: [
        { balances: [{ entitlement: { proRated: { to: "2027-06-30" } } }, {}] },
      ],
    });
    expect((await figuresOf(taking)).worker.leavingDate).toBeNull();
  });

  it("rejects where the database does", async () => {
    await expect(
      db.transaction().execute(async (trx) => {
        // Leaves the transaction refusing every query after it.
        await sql`select 1 / 0`.execute(trx).catch(() => undefined);
        return leaveYearFigures(trx, [taking.id], { today });
      }),
    ).rejects.toThrow("transaction is aborted");
  });
});

describe("The Leave years asked for", () => {
  it("are the one today falls in unless given, none where none is given, and each in the order given", async () => {
    const boundsOf = async (years?: FiguresAsked["years"]) =>
      (await figuresOf(taking, years && { years })).years.map(
        ({ leaveYear }) => leaveYear.bounds.start,
      );

    expect(await boundsOf()).toEqual(["2027-01-01"]);
    expect(await boundsOf(() => [])).toEqual([]);
    expect(
      await boundsOf((facts) => [
        ...holding("2028-05-01")(facts),
        ...holding("2026-05-01")(facts),
      ]),
    ).toEqual(["2028-01-01", "2026-01-01"]);
  });

  it("are chosen by the Worker's facts, given back with them", async () => {
    let given: WorkerFacts | undefined;
    const { years, ...facts } = await figuresOf(patterned, {
      years: (its) => {
        given = its;
        return [];
      },
    });

    expect(years).toEqual([]);
    expect(facts).toEqual(given);
    expect(facts).toMatchObject({
      worker: { id: patterned.id, archived: false },
      leaveYears: { startDate: "2020-01-06" },
      adjustments: [{ typeId: annual.id, days: 2 }],
      holidays: { workingWeek: [1, 2, 3, 4, 5] },
    });
    expect(facts.carryOvers.map(({ typeId }) => typeId).sort()).toEqual(
      [annual.id, flexi.id].sort(),
    );
  });
});

describe("A Worker's figures", () => {
  it("hold a Balance for each Type counted per Leave year, in its unit, and the days counted", async () => {
    const [year] = (await figuresOf(taking)).years;

    expect(year!.balances).toMatchObject([
      { type: { id: annual.id }, unit: "days", taken: 2, awaiting: 1 },
      {
        type: { id: flexi.id },
        unit: "hours",
        taken: 480,
        entitlement: { allowance: 12000, carryOvers: [{ days: 2400 }] },
      },
    ]);
    expect(year!.days.map(({ date, typeId }) => [date, typeId])).toEqual([
      ["2027-06-07", annual.id],
      ["2027-06-08", annual.id],
      ["2027-06-09", flexi.id],
      ["2027-12-06", annual.id],
    ]);
  });

  it("count Open Absence's days up to today", async () => {
    const [year] = (await figuresOf(resting)).years;

    expect(year!.days.map(({ date }) => date)).toEqual([
      "2027-11-08",
      "2027-11-09",
      "2027-11-10",
      "2027-11-11",
      "2027-11-12",
      "2027-11-15",
    ]);
  });

  it("forecast the days leave for an Arrival or an Occasion protects, by the Working days inside it", async () => {
    // 22 Working days in June 2027, and 6 from 8 to 15 November.
    expect((await annualOf(parent)).yearEnd).toMatchObject({
      protected: 22,
    });
    expect((await annualOf(injured)).yearEnd).toMatchObject({ protected: 6 });
  });

  it("add Floating Holidays, by the Worker's Region", async () => {
    // England's in 2027 observed on a weekday.
    const { entitlement } = await annualOf(floating);

    expect(entitlement.floatingHolidays).toBeGreaterThan(0);
    expect((await annualOf(taking)).entitlement).not.toHaveProperty(
      "floatingHolidays",
    );
  });

  it("run to a leaver's Leaving date, with no forecast of the year's end", async () => {
    const balance = await annualOf(leaver);

    expect(balance.entitlement.proRated).toMatchObject({ to: "2027-12-10" });
    expect(balance).not.toHaveProperty("yearEnd");
  });

  it("say what a Worker with none yet waits for, however far off, cut by what pauses it there", async () => {
    // 12 days from 1 March 2029, 306 of 365: 10.06, up to 10.5; less April's
    // paused twelfth.
    const { entitlement, noneYet } = await annualOf(waiting);

    expect(entitlement.days).toBe(0);
    expect(noneYet).toEqual({
      from: "2029-03-01",
      days: 9.5,
      earnedMonthly: true,
    });
  });
});

describe("Paused days", () => {
  it("cut an open year keeping its fractions, and one that closes rounded up to the half day", async () => {
    const open = await annualOf(parent);
    const closing = await annualOf(parent, { closes: true });

    // A whole June takes a twelfth of the 25: 2.08, leaving 22.92, up to 23.
    expect(open.entitlement.paused!.cut).toBeCloseTo(25 / 12);
    expect(open.entitlement.paused).not.toHaveProperty("roundedUp");
    expect(closing.entitlement.days - open.entitlement.days).toBeCloseTo(
      1 / 12,
    );
    expect(closing.entitlement.paused!.roundedUp).toBeCloseTo(1 / 12);
  });
});

describe("The Policies given", () => {
  it("are read by in place of those in use", async () => {
    const given = await effectivePolicies(db);
    const together = await countQueries(db, (on) =>
      leaveYearFigures(on, [taking.id], { today, policies: given }),
    );
    const read = await countQueries(db, (on) =>
      leaveYearFigures(on, [taking.id], { today }),
    );

    expect(together.value).toEqual(read.value);
    expect(together.queries).toBeLessThan(read.queries);
  });
});

describe("Beside what a Worker's page reads", () => {
  it("are the same Balances, in the Leave years it shows and those either side", async () => {
    // Not one waiting past what the page reads: its "None yet" misses
    // what pauses that year.
    for (const worker of everyone().filter((each) => each !== waiting)) {
      const found = (await approver.workerPolicy(worker.id))!;
      for (const year of [2026, 2027, 2028]) {
        const page = (await readWorkerYear(
          { time, timeOff: approver, policies },
          found,
          year,
          today,
        ))!;
        const { years } = await figuresOf(worker, {
          years: ({ leaveYears }) => {
            const shown = leaveYearsNamed(leaveYears, year);
            return [
              leaveYearBefore(leaveYears, shown[0]!.bounds),
              ...shown,
              leaveYearAfter(leaveYears, shown.at(-1)!.bounds),
            ];
          },
        });

        expect(years.flatMap(({ balances }) => balances)).toEqual(
          page.view.balances.map(({ colour, strip, ...balance }) => {
            void [colour, strip];
            return balance;
          }),
        );
      }
    }
  });
});

describe("A closed Leave year, once today's Policy differs", () => {
  beforeAll(async () => {
    const { id } = await policies.defaultPolicy();
    const set = await policies.setPolicyType(
      id,
      annual.id,
      perLeaveYear({ allowance: 30 }),
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  });

  it("is read by what its Carry-over stored, and the open one by today's", async () => {
    const closed = await annualOf(parent, { years: holding("2026-06-01") });

    // 25 − 2.08, up to 23, as it closed.
    expect(closed).toMatchObject({
      entitlement: { allowance: 25, days: 23, paused: { days: 30 } },
      left: 23,
    });
    const open = await annualOf(parent);
    expect(open.entitlement.allowance).toBe(30);
    expect(open.entitlement).not.toHaveProperty("paused");
  });
});
