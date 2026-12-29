// @vitest-environment node
import type { Country } from "@poc/ui/lib/countries";
import { type IsoWeekday, mondayToFriday } from "@poc/ui/lib/working-weeks";
import { describe, expect, it } from "vitest";

import {
  payDateMilestone,
  type Milestone,
  type MilestoneSide,
  type Parties,
} from "../milestone-sets";
import type { PayDateStructure } from "../pay-groups";
import { payPeriodContaining } from "./pay-periods";
import {
  calculateOffCycleSchedule,
  calculateSchedule,
  sameSchedule,
  type Calendar,
  type Holiday,
  type OffCycleSchedule,
  type OffCycleScheduleInput,
  type PartyPlace,
  type Schedule,
  type ScheduleInput,
  type ScheduleParties,
} from "./schedule";

/**
 * A small calendar: the Country-years held (`"GB 2027"`), any Working weeks
 * set, and the Holidays, each filed under its date's Country-year, which
 * must be held.
 */
function calendar({
  held,
  weeks = {},
  holidays = [],
}: {
  held: `${Country} ${number}`[];
  weeks?: Partial<Record<Country, IsoWeekday[]>>;
  holidays?: (Holiday & { country: Country })[];
}): Calendar {
  const countryYears = held.map((each) => {
    const [country, year] = each.split(" ") as [Country, string];
    return { country, year: Number(year), holidays: [] as Holiday[] };
  });
  for (const { country, ...holiday } of holidays) {
    const year = Number(holiday.date.slice(0, 4));
    const countryYear = countryYears.find(
      (each) => each.country === country && each.year === year,
    );
    if (!countryYear) throw new Error(`${country} ${year} isn't held`);
    countryYear.holidays.push(holiday);
  }
  return {
    workingWeeks: Object.entries(weeks).map(([country, days]) => ({
      country: country as Country,
      days,
    })),
    countryYears,
  };
}

type PartyName = "le" | "account" | "provider" | "team";

/** A Milestone `days` from its neighbour on `side`, kept by `parties`. */
function milestone(
  name: string,
  side: Exclude<MilestoneSide, "pay-date">,
  days: number,
  parties: PartyName[] = ["le"],
): Milestone {
  return {
    name,
    side,
    days,
    role: null,
    legalEntity: parties.includes("le"),
    account: parties.includes("account"),
    payrollProvider: parties.includes("provider"),
    operationsTeam: parties.includes("team"),
  };
}

const gb = { id: "le-gb", country: "GB", region: null } as const;
const gbProvider = { id: "pp-gb", country: "GB", region: null } as const;

/** An input paid by `rule`, its Milestones only the Pay date unless given. */
function input({
  structure,
  milestones = [payDateMilestone],
  parties = {
    legalEntity: gb,
    account: null,
    payrollProvider: gbProvider,
    operationsTeam: null,
  },
  held = ["GB 2025", "GB 2026", "GB 2027", "GB 2028"],
  weeks,
  holidays,
}: {
  structure: PayDateStructure;
  milestones?: Milestone[];
  parties?: ScheduleParties;
  held?: `${Country} ${number}`[];
  weeks?: Partial<Record<Country, IsoWeekday[]>>;
  holidays?: (Holiday & { country: Country })[];
}): ScheduleInput {
  return {
    structure,
    milestoneSetVersion: { id: "msv-1", milestones },
    parties,
    calendar: calendar({ held, weeks, holidays }),
  };
}

const monthly = (rule: PayDateStructure["rule"]): PayDateStructure => ({
  frequency: "monthly",
  periodStart: null,
  rule,
});
const semiMonthly = (rule: PayDateStructure["rule"]): PayDateStructure => ({
  frequency: "semi-monthly",
  periodStart: null,
  rule,
});
const counted = (
  frequency: "weekly" | "fortnightly" | "four-weekly",
  rule: PayDateStructure["rule"],
): PayDateStructure => ({ frequency, periodStart: "2026-01-05", rule });
/** A Quarterly, Half-yearly or Annual structure from `periodStart`, a 1st of a month. */
const inMonths = (
  frequency: "quarterly" | "half-yearly" | "annually",
  periodStart: string,
  rule: PayDateStructure["rule"],
): PayDateStructure => ({ frequency, periodStart, rule });

/** Whether `date` is a working day for `party` in `calendar`, worked out by hand. */
function isWorkingFor(
  { calendar }: { calendar: Calendar },
  party: PartyPlace,
  date: string,
) {
  if (party.closures?.some((closure) => closure.date === date)) return false;
  const worked = party.workedHolidays?.includes(date) ?? false;
  const week =
    calendar.workingWeeks.find(({ country }) => country === party.country)
      ?.days ?? mondayToFriday;
  const weekday = (((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) +
    1) as IsoWeekday;
  if (!week.includes(weekday)) return false;
  return (
    worked ||
    !calendar.countryYears
      .filter(({ country }) => country === party.country)
      .flatMap(({ holidays }) => holidays)
      .some(
        (holiday) =>
          (holiday.observed ?? holiday.date) === date &&
          (holiday.regions.length === 0 ||
            (party.region !== null && holiday.regions.includes(party.region))),
      )
  );
}

/**
 * The three invariants every Schedule keeps: its dates in order, each landed
 * on a working day for its Milestone's Parties, and none nearer the Pay
 * date than its gap alone put it.
 */
function expectInvariants(
  made: ScheduleInput | OffCycleScheduleInput,
  schedule: Schedule | OffCycleSchedule,
) {
  const { milestones } = made.milestoneSetVersion;
  const landed = schedule.dates.map(({ landed }) => landed);
  expect(landed).toEqual([...landed].sort());
  schedule.dates.forEach(({ gapAlone, landed }, index) => {
    const each = milestones[index]!;
    const keptBy = (Object.keys(made.parties) as (keyof Parties)[])
      .filter((party) => each[party])
      .map((party) => made.parties[party])
      .filter((party) => party != null);
    for (const party of keptBy) {
      expect(
        isWorkingFor(made, party, landed),
        `${each.name} on ${landed}`,
      ).toBe(true);
    }
    const later =
      each.side === "after" ||
      (each.side === "pay-date" &&
        "period" in schedule &&
        gapAlone > schedule.period.last);
    if (later) expect(landed >= gapAlone).toBe(true);
    else expect(landed <= gapAlone).toBe(true);
  });
}

/** The Schedule `made` gives for the period containing `date`, its invariants checked. */
function scheduleOf(made: ScheduleInput, date: string) {
  const outcome = calculateSchedule(
    made,
    payPeriodContaining(made.structure, date),
  );
  if (outcome.kind !== "made") {
    throw new Error(`No Schedule: ${JSON.stringify(outcome.reasons)}`);
  }
  expectInvariants(made, outcome.schedule);
  return outcome.schedule;
}

/** Each Milestone's name with its gap-alone and landed dates. */
const datesOf = (schedule: Schedule | OffCycleSchedule) =>
  Object.fromEntries(
    schedule.dates.map(({ milestone, gapAlone, landed }) => [
      milestone,
      [gapAlone, landed],
    ]),
  );

describe("calculateSchedule's Pay date", () => {
  it.each([
    [
      "Monthly, the last day",
      monthly({ kind: "last-day" }),
      "2027-03-01",
      "2027-03-31",
      "2027-03-31",
    ],
    [
      "Monthly, days before the end, off a Sunday",
      monthly({ kind: "days-before-end", days: 3 }),
      "2027-03-01",
      "2027-03-28",
      "2027-03-26",
    ],
    [
      "Monthly, days after the end",
      monthly({ kind: "days-after-end", days: 5 }),
      "2027-03-01",
      "2027-04-05",
      "2027-04-05",
    ],
    [
      "Monthly, the last Friday",
      monthly({
        kind: "weekday",
        weekday: "friday",
        placement: "last-of-period",
      }),
      "2027-03-01",
      "2027-03-26",
      "2027-03-26",
    ],
    [
      "Monthly, the first Monday after",
      monthly({
        kind: "weekday",
        weekday: "monday",
        placement: "first-after-end",
      }),
      "2027-03-01",
      "2027-04-05",
      "2027-04-05",
    ],
    [
      "Monthly, day 31 in February",
      monthly({ kind: "day-of-month", day: 31, month: "period-month" }),
      "2027-02-01",
      "2027-02-28",
      "2027-02-26",
    ],
    [
      "Monthly, the 15th of the next month",
      monthly({ kind: "day-of-month", day: 15, month: "following-month" }),
      "2027-03-01",
      "2027-04-15",
      "2027-04-15",
    ],
    [
      "Monthly, day 31 of a short next month",
      monthly({ kind: "day-of-month", day: 31, month: "following-month" }),
      "2027-03-01",
      "2027-04-30",
      "2027-04-30",
    ],
    [
      "Semi-monthly, the last day of a second half",
      semiMonthly({ kind: "last-day" }),
      "2027-03-20",
      "2027-03-31",
      "2027-03-31",
    ],
    [
      "Semi-monthly, days before the end, off a Saturday",
      semiMonthly({ kind: "days-before-end", days: 2 }),
      "2027-03-01",
      "2027-03-13",
      "2027-03-12",
    ],
    [
      "Semi-monthly, the last Friday of a first half",
      semiMonthly({
        kind: "weekday",
        weekday: "friday",
        placement: "last-of-period",
      }),
      "2027-03-01",
      "2027-03-12",
      "2027-03-12",
    ],
    [
      "Semi-monthly, days after a short half's end",
      semiMonthly({ kind: "days-after-end", days: 1 }),
      "2027-02-20",
      "2027-03-01",
      "2027-03-01",
    ],
    [
      "Weekly, the last day, off a Sunday",
      counted("weekly", { kind: "last-day" }),
      "2026-01-07",
      "2026-01-11",
      "2026-01-09",
    ],
    [
      "Weekly, the last Friday",
      counted("weekly", {
        kind: "weekday",
        weekday: "friday",
        placement: "last-of-period",
      }),
      "2026-01-07",
      "2026-01-09",
      "2026-01-09",
    ],
    [
      "Weekly, the first Friday after",
      counted("weekly", {
        kind: "weekday",
        weekday: "friday",
        placement: "first-after-end",
      }),
      "2026-01-07",
      "2026-01-16",
      "2026-01-16",
    ],
    [
      "Weekly, days after the end",
      counted("weekly", { kind: "days-after-end", days: 3 }),
      "2026-01-07",
      "2026-01-14",
      "2026-01-14",
    ],
    [
      "Fortnightly, days before the end",
      counted("fortnightly", { kind: "days-before-end", days: 4 }),
      "2026-01-10",
      "2026-01-14",
      "2026-01-14",
    ],
    [
      "Fortnightly, the last day",
      counted("fortnightly", { kind: "last-day" }),
      "2026-01-20",
      "2026-02-01",
      "2026-01-30",
    ],
    [
      "Four-weekly, counted back from its anchor",
      counted("four-weekly", {
        kind: "weekday",
        weekday: "thursday",
        placement: "last-of-period",
      }),
      "2025-12-01",
      "2025-12-04",
      "2025-12-04",
    ],
    [
      "Four-weekly, days after the end",
      counted("four-weekly", { kind: "days-after-end", days: 1 }),
      "2026-01-05",
      "2026-02-02",
      "2026-02-02",
    ],
    [
      "Quarterly, the last day of a calendar quarter",
      inMonths("quarterly", "2027-01-01", { kind: "last-day" }),
      "2027-02-10",
      "2027-03-31",
      "2027-03-31",
    ],
    [
      "Quarterly out of step with the calendar, the last day, off a Saturday",
      inMonths("quarterly", "2027-02-01", { kind: "last-day" }),
      "2027-05-10",
      "2027-07-31",
      "2027-07-30",
    ],
    [
      "Quarterly, days before the end",
      inMonths("quarterly", "2027-02-01", {
        kind: "days-before-end",
        days: 10,
      }),
      "2027-02-01",
      "2027-04-20",
      "2027-04-20",
    ],
    [
      "Quarterly, 92 days after the end, the cap",
      inMonths("quarterly", "2027-01-01", { kind: "days-after-end", days: 92 }),
      "2027-04-01",
      "2027-09-30",
      "2027-09-30",
    ],
    [
      "Quarterly, the last Friday",
      inMonths("quarterly", "2027-01-01", {
        kind: "weekday",
        weekday: "friday",
        placement: "last-of-period",
      }),
      "2027-01-01",
      "2027-03-26",
      "2027-03-26",
    ],
    [
      "Quarterly, the first Monday after",
      inMonths("quarterly", "2027-01-01", {
        kind: "weekday",
        weekday: "monday",
        placement: "first-after-end",
      }),
      "2027-01-01",
      "2027-04-05",
      "2027-04-05",
    ],
    [
      "Quarterly, the 25th of its last month, off a Sunday",
      inMonths("quarterly", "2027-02-01", {
        kind: "day-of-month",
        day: 25,
        month: "period-month",
      }),
      "2027-03-01",
      "2027-04-25",
      "2027-04-23",
    ],
    [
      "Quarterly, day 31 of the month after",
      inMonths("quarterly", "2027-02-01", {
        kind: "day-of-month",
        day: 31,
        month: "following-month",
      }),
      "2027-03-01",
      "2027-05-31",
      "2027-05-31",
    ],
    [
      "Half-yearly counted back from its start, the last day",
      inMonths("half-yearly", "2027-07-01", { kind: "last-day" }),
      "2027-03-01",
      "2027-06-30",
      "2027-06-30",
    ],
    [
      "Half-yearly, 184 days after the end, the cap",
      inMonths("half-yearly", "2027-01-01", {
        kind: "days-after-end",
        days: 184,
      }),
      "2027-01-01",
      "2027-12-31",
      "2027-12-31",
    ],
    [
      "Half-yearly out of step, the 15th of the month after, off a Sunday and later",
      inMonths("half-yearly", "2027-02-01", {
        kind: "day-of-month",
        day: 15,
        month: "following-month",
      }),
      "2027-07-31",
      "2027-08-15",
      "2027-08-16",
    ],
    [
      "Annually along a financial year, the last day",
      inMonths("annually", "2027-04-01", { kind: "last-day" }),
      "2027-06-01",
      "2028-03-31",
      "2028-03-31",
    ],
    [
      "Annually, the 25th of its last month, off a Saturday",
      inMonths("annually", "2027-01-01", {
        kind: "day-of-month",
        day: 25,
        month: "period-month",
      }),
      "2027-06-01",
      "2027-12-25",
      "2027-12-24",
    ],
    [
      "Annually along a financial year, the first Friday after",
      inMonths("annually", "2026-04-01", {
        kind: "weekday",
        weekday: "friday",
        placement: "first-after-end",
      }),
      "2027-01-01",
      "2027-04-02",
      "2027-04-02",
    ],
  ])("%s", (_, structure, date, gapAlone, landed) => {
    const schedule = scheduleOf(input({ structure }), date);
    expect(datesOf(schedule)).toEqual({ "Pay date": [gapAlone, landed] });
  });

  it("puts an Annual Pay date 366 days after the end, the cap, off a Sunday into the next year", () => {
    const schedule = scheduleOf(
      input({
        structure: inMonths("annually", "2027-01-01", {
          kind: "days-after-end",
          days: 366,
        }),
        held: ["GB 2027", "GB 2028", "GB 2029"],
      }),
      "2027-06-01",
    );
    expect(datesOf(schedule)).toEqual({
      "Pay date": ["2028-12-31", "2029-01-01"],
    });
  });
});

const lastDay = monthly({ kind: "last-day" });

describe("calculateSchedule's moves", () => {
  it("moves a Pay date earlier off a Holiday, saying whose", () => {
    const schedule = scheduleOf(
      input({
        structure: monthly({
          kind: "weekday",
          weekday: "friday",
          placement: "last-of-period",
        }),
        holidays: [
          {
            country: "GB",
            name: "Good Friday",
            date: "2027-03-26",
            regions: [],
          },
        ],
      }),
      "2027-03-01",
    );
    expect(schedule.dates).toEqual([
      {
        milestone: "Pay date",
        gapAlone: "2027-03-26",
        landed: "2027-03-25",
        movedBecause: [
          {
            kind: "holiday",
            name: "Good Friday",
            party: "legalEntity",
            place: "GB",
          },
        ],
      },
    ]);
  });

  it("pushes a Pay date past its period's end later", () => {
    const schedule = scheduleOf(
      input({
        structure: monthly({ kind: "days-after-end", days: 2 }),
        holidays: [
          {
            country: "GB",
            name: "Founders' Day",
            date: "2027-04-02",
            regions: [],
          },
        ],
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      "Pay date": ["2027-04-02", "2027-04-05"],
    });
  });

  it("says a day outside the Working week moved a date", () => {
    const schedule = scheduleOf(
      input({ structure: monthly({ kind: "days-before-end", days: 3 }) }),
      "2027-03-01",
    );
    expect(schedule.dates[0]!.movedBecause).toEqual([
      { kind: "outside-working-week", party: "legalEntity", country: "GB" },
    ]);
  });

  it("cascades a chain off a run of Holidays, a gap of 0 landing with its neighbour", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        milestones: [
          milestone("Input cutoff", "before", 1),
          milestone("Funding", "before", 0, ["le", "provider"]),
          milestone("Approval", "before", 2, ["provider"]),
          payDateMilestone,
          milestone("Payslips", "after", 0, ["provider"]),
        ],
        holidays: [
          {
            country: "GB",
            name: "Spring Day",
            date: "2027-03-25",
            regions: [],
          },
          {
            country: "GB",
            name: "Good Friday",
            date: "2027-03-26",
            regions: [],
          },
          {
            country: "GB",
            name: "Easter Monday",
            date: "2027-03-29",
            regions: [],
          },
        ],
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      "Input cutoff": ["2027-03-23", "2027-03-23"],
      Funding: ["2027-03-24", "2027-03-24"],
      Approval: ["2027-03-29", "2027-03-24"],
      "Pay date": ["2027-03-31", "2027-03-31"],
      Payslips: ["2027-03-31", "2027-03-31"],
    });
  });

  it("lands a Milestone only on a day every Party's Country works", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        milestones: [
          milestone("Approval", "before", 5, ["le", "provider"]),
          payDateMilestone,
          milestone("Payslips", "after", 3, ["provider"]),
        ],
        parties: {
          legalEntity: gb,
          account: null,
          payrollProvider: { id: "pp-ae", country: "AE", region: null },
          operationsTeam: null,
        },
        held: ["GB 2027", "AE 2027"],
        weeks: { AE: [7, 1, 2, 3, 4] },
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      Approval: ["2027-03-26", "2027-03-25"],
      "Pay date": ["2027-03-31", "2027-03-31"],
      Payslips: ["2027-04-03", "2027-04-04"],
    });
    expect(schedule.dates[0]!.movedBecause).toEqual([
      { kind: "outside-working-week", party: "payrollProvider", country: "AE" },
    ]);
  });

  it("moves off a Holiday kept only by the Party's Region", () => {
    const stAndrews = {
      country: "GB",
      name: "St Andrew's Day",
      date: "2027-11-30",
      regions: ["GB-SCT"],
    } as const;
    const inScotland = scheduleOf(
      input({
        structure: lastDay,
        parties: {
          legalEntity: { id: "le-sct", country: "GB", region: "GB-SCT" },
          account: null,
          payrollProvider: null,
          operationsTeam: null,
        },
        holidays: [stAndrews],
      }),
      "2027-11-01",
    );
    expect(inScotland.dates[0]).toMatchObject({
      gapAlone: "2027-11-30",
      landed: "2027-11-29",
      movedBecause: [
        {
          kind: "holiday",
          name: "St Andrew's Day",
          party: "legalEntity",
          place: "GB-SCT",
        },
      ],
    });
    const inEngland = scheduleOf(
      input({
        structure: lastDay,
        parties: {
          legalEntity: { id: "le-eng", country: "GB", region: "GB-ENG" },
          account: null,
          payrollProvider: null,
          operationsTeam: null,
        },
        holidays: [stAndrews],
      }),
      "2027-11-01",
    );
    expect(datesOf(inEngland)).toEqual({
      "Pay date": ["2027-11-30", "2027-11-30"],
    });
  });

  it("moves off a Holiday's Observed date, and works its date", () => {
    const made = input({
      structure: monthly({ kind: "days-before-end", days: 26 }),
      milestones: [
        milestone("Approval", "before", 1),
        payDateMilestone,
        milestone("Payslips", "after", 1),
      ],
      holidays: [
        {
          country: "GB",
          name: "Summer Day",
          date: "2027-07-01",
          observed: "2027-07-05",
          regions: [],
        },
      ],
    });
    expect(datesOf(scheduleOf(made, "2027-07-01"))).toEqual({
      Approval: ["2027-07-01", "2027-07-01"],
      "Pay date": ["2027-07-05", "2027-07-02"],
      Payslips: ["2027-07-03", "2027-07-06"],
    });
  });

  it("reaches back into the previous Country-year for a December Milestone", () => {
    const made = input({
      structure: monthly({
        kind: "day-of-month",
        day: 5,
        month: "period-month",
      }),
      milestones: [milestone("Funding", "before", 10), payDateMilestone],
      holidays: [
        {
          country: "GB",
          name: "Christmas Day",
          date: "2026-12-25",
          regions: [],
        },
      ],
    });
    expect(datesOf(scheduleOf(made, "2027-01-01"))).toEqual({
      Funding: ["2026-12-26", "2026-12-24"],
      "Pay date": ["2027-01-05", "2027-01-05"],
    });
  });
});

describe("calculateSchedule's Closures", () => {
  it("moves a Pay date off its Legal Entity's Closure, as off a Holiday", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        parties: {
          legalEntity: {
            ...gb,
            closures: [{ date: "2027-03-31", name: "Year end" }],
          },
          account: null,
          payrollProvider: gbProvider,
          operationsTeam: null,
        },
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      "Pay date": ["2027-03-31", "2027-03-30"],
    });
    expect(schedule.dates[0]!.movedBecause).toEqual([
      { kind: "closure", name: "Year end", party: "legalEntity" },
    ]);
  });

  const closed = (...dates: string[]) => ({
    legalEntity: {
      ...gb,
      closures: dates.map((date) => ({ date, name: null })),
    },
    account: null,
    payrollProvider: gbProvider,
    operationsTeam: null,
  });

  it("moves a Milestone the Legal Entity keeps off its Closure, away from the Pay date", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        milestones: [
          milestone("Approval", "before", 2, ["le", "provider"]),
          payDateMilestone,
          milestone("Payslips", "after", 1, ["le"]),
        ],
        parties: closed("2027-03-29", "2027-04-01"),
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      Approval: ["2027-03-29", "2027-03-26"],
      "Pay date": ["2027-03-31", "2027-03-31"],
      Payslips: ["2027-04-01", "2027-04-02"],
    });
  });

  it("keeps its Parties' Closures from its first date to its last among its inputs", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        milestones: [
          milestone("Approval", "before", 2, ["le", "provider"]),
          payDateMilestone,
          milestone("Payslips", "after", 1, ["le"]),
        ],
        parties: closed("2027-03-25", "2027-03-29", "2027-04-01", "2027-04-05"),
      }),
      "2027-03-01",
    );
    expect(schedule.inputs.parties).toEqual({
      legalEntity: {
        ...gb,
        closures: [
          { date: "2027-03-29", name: null },
          { date: "2027-04-01", name: null },
        ],
      },
      payrollProvider: gbProvider,
    });
  });

  it("keeps no list for a Party with no Closures in its span", () => {
    const schedule = scheduleOf(
      input({ structure: lastDay, parties: closed("2027-05-03") }),
      "2027-03-01",
    );
    expect(schedule.inputs.parties).toEqual({ legalEntity: gb });
  });

  it("doesn't move a Milestone the Legal Entity doesn't keep off its Closure", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        milestones: [
          milestone("Approval", "before", 2, ["provider"]),
          payDateMilestone,
        ],
        parties: closed("2027-03-29"),
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      Approval: ["2027-03-29", "2027-03-29"],
      "Pay date": ["2027-03-31", "2027-03-31"],
    });
  });
});

describe("calculateSchedule's Worked Holidays", () => {
  /** Paid on the 28th: in December 2026, Boxing Day's Observed date. */
  const on28th = monthly({
    kind: "day-of-month",
    day: 28,
    month: "period-month",
  });
  const christmas = [
    {
      country: "GB",
      name: "Christmas Day",
      date: "2026-12-25",
      regions: [],
    },
    {
      country: "GB",
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
      regions: [],
    },
  ] satisfies (Holiday & { country: Country })[];

  /** The Parties, the Legal Entity and Payroll provider working `le` and `provider`. */
  const working = (le: string[], provider: string[] = []) => ({
    legalEntity: { ...gb, workedHolidays: le },
    account: null,
    payrollProvider: { ...gbProvider, workedHolidays: provider },
    operationsTeam: null,
  });

  it("makes a Holiday's Observed date working for the Legal Entity, so the Pay date stays on it", () => {
    const schedule = scheduleOf(
      input({
        structure: on28th,
        holidays: christmas,
        parties: working(["2026-12-28"]),
      }),
      "2026-12-01",
    );
    expect(schedule.dates).toEqual([
      {
        milestone: "Pay date",
        gapAlone: "2026-12-28",
        landed: "2026-12-28",
        movedBecause: [],
      },
    ]);
  });

  it("does nothing on a Holiday's date when it has an Observed date, nor on a date with no Holiday", () => {
    const made = input({
      structure: on28th,
      holidays: christmas,
      parties: working(["2026-12-26", "2026-12-24"]),
    });
    expect(datesOf(scheduleOf(made, "2026-12-01"))).toEqual({
      "Pay date": ["2026-12-28", "2026-12-24"],
    });
  });

  it("never makes a day outside the Working week working", () => {
    const made = input({
      structure: monthly({
        kind: "day-of-month",
        day: 26,
        month: "period-month",
      }),
      holidays: [
        {
          country: "GB",
          name: "Saturday's Day",
          date: "2026-12-26",
          regions: [],
        },
        christmas[0],
      ],
      parties: working(["2026-12-26"]),
    });
    expect(datesOf(scheduleOf(made, "2026-12-01"))).toEqual({
      "Pay date": ["2026-12-26", "2026-12-24"],
    });
  });

  it("makes a day working for its own Party only: a Milestone others keep still moves", () => {
    const made = input({
      structure: on28th,
      holidays: christmas,
      milestones: [
        milestone("Approval", "before", 0, ["le", "provider"]),
        payDateMilestone,
      ],
      parties: working(["2026-12-28"]),
    });
    const schedule = scheduleOf(made, "2026-12-01");
    expect(datesOf(schedule)).toEqual({
      Approval: ["2026-12-28", "2026-12-24"],
      "Pay date": ["2026-12-28", "2026-12-28"],
    });
    expect(schedule.dates[0]!.movedBecause).toEqual([
      {
        kind: "holiday",
        name: "Boxing Day",
        party: "payrollProvider",
        place: "GB",
      },
    ]);
  });

  it("keeps its Parties' Worked Holidays in its span among its inputs, and no list for one with none there", () => {
    const schedule = scheduleOf(
      input({
        structure: on28th,
        holidays: christmas,
        milestones: [
          milestone("Approval", "before", 0, ["le", "provider"]),
          payDateMilestone,
        ],
        parties: working(
          ["2026-12-01", "2026-12-25", "2026-12-28"],
          ["2027-01-01"],
        ),
      }),
      "2026-12-01",
    );
    expect(schedule.inputs.parties).toEqual({
      legalEntity: { ...gb, workedHolidays: ["2026-12-25", "2026-12-28"] },
      payrollProvider: gbProvider,
    });
  });
});

describe("calculateSchedule's Operations team", () => {
  // A Legal Entity in GB, with its Payroll provider, operated by a team in
  // Scotland unless given: Approval, the team's and the Payroll
  // provider's, 1 day before a Pay date on the last day.
  const team = { id: "ot-sct", country: "GB", region: "GB-SCT" } as const;
  const teamInput = (
    extra: Partial<Parameters<typeof input>[0]> & {
      operationsTeam?: ScheduleParties["operationsTeam"];
      approvalBy?: PartyName[];
      gap?: number;
    } = {},
  ) => {
    const {
      operationsTeam = team,
      approvalBy = ["team"],
      gap = 1,
      ...rest
    } = extra;
    return input({
      structure: lastDay,
      milestones: [
        milestone("Approval", "before", gap, approvalBy),
        payDateMilestone,
      ],
      parties: {
        legalEntity: gb,
        account: null,
        payrollProvider: gbProvider,
        operationsTeam,
      },
      ...rest,
    });
  };

  it("moves a Milestone off a day outside the team's Country's Working week", () => {
    // Fri 30 Apr is the Pay date, and Approval's on the same day, but the
    // team's in AE, which works Sunday to Thursday.
    const schedule = scheduleOf(
      teamInput({
        gap: 0,
        operationsTeam: { id: "ot-ae", country: "AE", region: null },
        held: ["GB 2027", "AE 2027"],
        weeks: { AE: [7, 1, 2, 3, 4] },
      }),
      "2027-04-01",
    );
    expect(schedule.dates[0]).toEqual({
      milestone: "Approval",
      gapAlone: "2027-04-30",
      landed: "2027-04-29",
      movedBecause: [
        {
          kind: "outside-working-week",
          party: "operationsTeam",
          country: "AE",
        },
      ],
    });
  });

  it("moves a Milestone off a Holiday of the team's whole Country", () => {
    const schedule = scheduleOf(
      teamInput({
        operationsTeam: { id: "ot-ie", country: "IE", region: null },
        held: ["GB 2027", "IE 2027"],
        holidays: [
          { country: "IE", name: "Team Day", date: "2027-03-30", regions: [] },
        ],
      }),
      "2027-03-01",
    );
    expect(schedule.dates[0]).toEqual({
      milestone: "Approval",
      gapAlone: "2027-03-30",
      landed: "2027-03-29",
      movedBecause: [
        {
          kind: "holiday",
          name: "Team Day",
          party: "operationsTeam",
          place: "IE",
        },
      ],
    });
  });

  it("moves a Milestone off a Holiday of the team's Region, and not another's", () => {
    const holidays = [
      {
        country: "GB" as const,
        name: "St Andrew's Day",
        date: "2027-11-29",
        regions: ["GB-SCT"],
      },
    ];
    const inScotland = scheduleOf(teamInput({ holidays }), "2027-11-01");
    expect(inScotland.dates[0]).toEqual({
      milestone: "Approval",
      gapAlone: "2027-11-29",
      landed: "2027-11-26",
      movedBecause: [
        {
          kind: "holiday",
          name: "St Andrew's Day",
          party: "operationsTeam",
          place: "GB-SCT",
        },
      ],
    });
    const inEngland = scheduleOf(
      teamInput({
        operationsTeam: { id: "ot-uk", country: "GB", region: null },
        holidays,
      }),
      "2027-11-01",
    );
    expect(datesOf(inEngland)).toEqual({
      Approval: ["2027-11-29", "2027-11-29"],
      "Pay date": ["2027-11-30", "2027-11-30"],
    });
  });

  it("lands a Milestone only on a day that works for the team and each other Party", () => {
    // The team's Holiday is Tue 30 Mar, the Payroll provider's Mon 29
    // Mar: Approval, kept by both, lands on Fri 26 Mar.
    const schedule = scheduleOf(
      teamInput({
        approvalBy: ["team", "provider"],
        operationsTeam: { id: "ot-ie", country: "IE", region: null },
        held: ["GB 2027", "IE 2027"],
        holidays: [
          { country: "IE", name: "Team Day", date: "2027-03-30", regions: [] },
          {
            country: "GB",
            name: "Provider Day",
            date: "2027-03-29",
            regions: [],
          },
        ],
      }),
      "2027-03-01",
    );
    expect(datesOf(schedule)).toEqual({
      Approval: ["2027-03-30", "2027-03-26"],
      "Pay date": ["2027-03-31", "2027-03-31"],
    });
  });

  it("keeps the team's id, Country and Region among the Schedule's inputs", () => {
    const schedule = scheduleOf(teamInput(), "2027-03-01");
    expect(schedule.inputs.parties).toEqual({
      legalEntity: gb,
      operationsTeam: team,
    });
  });

  it("can't make one when a Milestone names the team and the Legal Entity has none", () => {
    const outcome = calculateSchedule(teamInput({ operationsTeam: null }), {
      first: "2027-03-01",
      last: "2027-03-31",
    });
    expect(outcome).toEqual({
      kind: "unmade",
      reasons: [{ kind: "missing-party", party: "operationsTeam" }],
    });
  });

  it("can't make one when a Milestone names the team with another Party and the Legal Entity has none", () => {
    const outcome = calculateSchedule(
      teamInput({ operationsTeam: null, approvalBy: ["le", "team"] }),
      { first: "2027-03-01", last: "2027-03-31" },
    );
    expect(outcome).toEqual({
      kind: "unmade",
      reasons: [{ kind: "missing-party", party: "operationsTeam" }],
    });
  });
});

describe("calculateSchedule's reasons it can't make one", () => {
  const reasonsOf = (made: ScheduleInput, date: string) => {
    const outcome = calculateSchedule(
      made,
      payPeriodContaining(made.structure, date),
    );
    return outcome.kind === "unmade" ? outcome.reasons : [];
  };

  it("names the previous Country-year a December Milestone needs", () => {
    expect(
      reasonsOf(
        input({
          structure: monthly({
            kind: "day-of-month",
            day: 5,
            month: "period-month",
          }),
          milestones: [milestone("Funding", "before", 10), payDateMilestone],
          held: ["GB 2027"],
        }),
        "2027-01-01",
      ),
    ).toEqual([{ kind: "missing-country-year", country: "GB", year: 2026 }]);
  });

  it("finds a missing Country-year by walking the days a move steps across", () => {
    expect(
      reasonsOf(
        input({
          structure: monthly({
            kind: "day-of-month",
            day: 5,
            month: "period-month",
          }),
          milestones: [milestone("Funding", "before", 2), payDateMilestone],
          held: ["GB 2027"],
          holidays: [
            {
              country: "GB",
              name: "New Year's Day",
              date: "2027-01-01",
              regions: [],
            },
          ],
        }),
        "2027-01-01",
      ),
    ).toEqual([{ kind: "missing-country-year", country: "GB", year: 2026 }]);
  });

  it("names each Country's missing year, Parties in two Countries", () => {
    expect(
      reasonsOf(
        input({
          structure: lastDay,
          milestones: [
            milestone("Approval", "before", 1, ["le", "provider"]),
            payDateMilestone,
          ],
          parties: {
            legalEntity: gb,
            account: null,
            payrollProvider: { id: "pp-ie", country: "IE", region: null },
            operationsTeam: null,
          },
          held: [],
        }),
        "2027-03-01",
      ),
    ).toEqual([
      { kind: "missing-country-year", country: "GB", year: 2027 },
      { kind: "missing-country-year", country: "IE", year: 2027 },
    ]);
  });

  it("names the Parties of a Milestone whose Working weeks share no day", () => {
    expect(
      reasonsOf(
        input({
          structure: lastDay,
          milestones: [
            milestone("Approval", "before", 1, ["le", "provider"]),
            payDateMilestone,
          ],
          parties: {
            legalEntity: gb,
            account: null,
            payrollProvider: { id: "pp-ae", country: "AE", region: null },
            operationsTeam: null,
          },
          held: ["GB 2027", "AE 2027"],
          weeks: { AE: [6, 7] },
        }),
        "2027-03-01",
      ),
    ).toEqual([
      {
        kind: "no-shared-working-day",
        parties: ["legalEntity", "payrollProvider"],
      },
    ]);
  });

  it("gives up on a date with no working day within a month of it", () => {
    const everyDay = Array.from({ length: 365 }, (_, index) => ({
      country: "GB" as const,
      name: "Holiday",
      date: new Date(Date.UTC(2027, 0, 1 + index)).toISOString().slice(0, 10),
      regions: [],
    }));
    expect(
      reasonsOf(
        input({
          structure: lastDay,
          held: ["GB 2026", "GB 2027"],
          holidays: everyDay,
        }),
        "2027-12-01",
      ),
    ).toEqual([{ kind: "no-shared-working-day", parties: ["legalEntity"] }]);
  });

  it("names a Party a Milestone needs and the Pay group hasn't", () => {
    expect(
      reasonsOf(
        input({
          structure: lastDay,
          milestones: [
            milestone("Approval", "before", 1, ["provider"]),
            milestone("Funding", "before", 1, ["le", "account"]),
            payDateMilestone,
          ],
          parties: {
            legalEntity: gb,
            account: null,
            payrollProvider: null,
            operationsTeam: null,
          },
        }),
        "2027-03-01",
      ),
    ).toEqual([{ kind: "missing-party", party: "payrollProvider" }]);
  });

  it("makes one when a Milestone keeps another of its Parties", () => {
    expect(
      reasonsOf(
        input({
          structure: lastDay,
          milestones: [
            milestone("Approval", "before", 1, ["le", "provider"]),
            payDateMilestone,
          ],
          parties: {
            legalEntity: gb,
            account: null,
            payrollProvider: null,
            operationsTeam: null,
          },
        }),
        "2027-03-01",
      ),
    ).toEqual([]);
  });
});

describe("calculateSchedule's inputs", () => {
  it("keeps what it was built from: the Parties its Milestones keep and their Countries' Working weeks", () => {
    const schedule = scheduleOf(
      input({
        structure: lastDay,
        milestones: [
          milestone("Approval", "before", 1, ["le", "provider"]),
          payDateMilestone,
        ],
        parties: {
          legalEntity: { id: "le-sct", country: "GB", region: "GB-SCT" },
          account: { id: "acc-fr", country: "FR", region: null },
          payrollProvider: { id: "pp-ae", country: "AE", region: null },
          operationsTeam: null,
        },
        held: ["GB 2027", "AE 2027"],
        weeks: { AE: [7, 1, 2, 3, 4], FR: [1, 2, 3, 4] },
      }),
      "2027-03-01",
    );
    expect(schedule.period).toEqual({
      first: "2027-03-01",
      last: "2027-03-31",
    });
    expect(schedule.inputs).toEqual({
      milestoneSetVersionId: "msv-1",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      parties: {
        legalEntity: { id: "le-sct", country: "GB", region: "GB-SCT" },
        payrollProvider: { id: "pp-ae", country: "AE", region: null },
      },
      workingWeeks: [
        { country: "AE", days: [7, 1, 2, 3, 4] },
        { country: "GB", days: [1, 2, 3, 4, 5] },
      ],
    });
  });
});

describe("sameSchedule", () => {
  const goodFriday = {
    country: "GB",
    name: "Good Friday",
    date: "2027-03-26",
    regions: [],
  } as const;
  const base = {
    structure: monthly({
      kind: "weekday",
      weekday: "friday",
      placement: "last-of-period",
    }),
    milestones: [
      milestone("Approval", "before", 2, ["le", "provider"]),
      payDateMilestone,
    ],
    holidays: [goodFriday],
  };
  const march = (made: ScheduleInput) => scheduleOf(made, "2027-03-01");
  const before = march(input(base));

  it("matches the same calculation", () => {
    expect(sameSchedule(before, march(input(base)))).toBe(true);
  });

  it("ignores why a date moved", () => {
    const renamed = { ...goodFriday, name: "Holy Friday" };
    expect(
      sameSchedule(before, march(input({ ...base, holidays: [renamed] }))),
    ).toBe(true);
  });

  it("matches a Schedule read back with its keys in another order", () => {
    const readBack = JSON.parse(
      JSON.stringify(before, (_, value: unknown) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).reverse())
          : value,
      ),
    ) as Schedule;
    expect(sameSchedule(before, readBack)).toBe(true);
  });

  it("notices a date that moved", () => {
    const easter = { ...goodFriday, name: "Holy Thursday", date: "2027-03-25" };
    expect(
      sameSchedule(
        before,
        march(input({ ...base, holidays: [goodFriday, easter] })),
      ),
    ).toBe(false);
  });

  it("notices a gap-alone date that changed when the landed one didn't", () => {
    expect(
      sameSchedule(
        before,
        march(
          input({
            ...base,
            milestones: [
              milestone("Approval", "before", 3, ["le", "provider"]),
              payDateMilestone,
            ],
          }),
        ),
      ),
    ).toBe(false);
  });

  it.each<[string, Partial<ScheduleInput>]>([
    [
      "the Milestone set version",
      { milestoneSetVersion: { id: "msv-2", milestones: base.milestones } },
    ],
    [
      "the Pay date rule",
      { structure: monthly({ kind: "days-before-end", days: 5 }) },
    ],
    [
      "a Party's Region",
      {
        parties: {
          legalEntity: { ...gb, region: "GB-ENG" },
          account: null,
          payrollProvider: gbProvider,
          operationsTeam: null,
        },
      },
    ],
    [
      "a Party",
      {
        parties: {
          legalEntity: gb,
          account: null,
          payrollProvider: { ...gbProvider, id: "pp-other" },
          operationsTeam: null,
        },
      },
    ],
  ])("notices a changed input: %s", (_, change) => {
    const after = march({ ...input(base), ...change });
    expect(after.dates.map(({ landed }) => landed)).toEqual(
      before.dates.map(({ landed }) => landed),
    );
    expect(sameSchedule(before, after)).toBe(false);
  });

  it("notices a changed Working week that moved no date", () => {
    const after = march(input({ ...base, weeks: { GB: [1, 2, 3, 4, 5, 6] } }));
    expect(datesOf(after)).toEqual(datesOf(before));
    expect(sameSchedule(before, after)).toBe(false);
  });
});

describe("calculateOffCycleSchedule", () => {
  /** An Off-cycle's input, paid on the picked `payDate`. */
  const offCycle = (
    payDate: string,
    rest: Omit<Parameters<typeof input>[0], "structure"> = {},
  ): OffCycleScheduleInput => {
    const made = input({ structure: monthly({ kind: "last-day" }), ...rest });
    return {
      payDate,
      milestoneSetVersion: made.milestoneSetVersion,
      parties: made.parties,
      calendar: made.calendar,
    };
  };
  const scheduleOn = (made: OffCycleScheduleInput) => {
    const outcome = calculateOffCycleSchedule(made);
    if (outcome.kind !== "made") {
      throw new Error(`No Schedule: ${JSON.stringify(outcome.reasons)}`);
    }
    expectInvariants(made, outcome.schedule);
    return outcome.schedule;
  };
  const funding = milestone("Funding", "before", 3, ["le", "provider"]);
  const report = milestone("Report", "after", 2);

  it.each([
    ["a working day stays", "2027-03-10", "2027-03-10"],
    ["a Saturday moves to the Friday before", "2027-03-13", "2027-03-12"],
    ["a Sunday moves to the Friday before", "2027-03-14", "2027-03-12"],
  ])("pays on the picked date: %s", (_, picked, landed) => {
    expect(datesOf(scheduleOn(offCycle(picked)))).toEqual({
      "Pay date": [picked, landed],
    });
  });

  it("moves a picked date off a Holiday to the working day before, saying why", () => {
    const schedule = scheduleOn(
      offCycle("2027-03-26", {
        holidays: [
          {
            country: "GB",
            name: "Good Friday",
            date: "2027-03-26",
            regions: [],
          },
        ],
      }),
    );
    expect(schedule.dates).toEqual([
      {
        milestone: "Pay date",
        gapAlone: "2027-03-26",
        landed: "2027-03-25",
        movedBecause: [
          {
            kind: "holiday",
            name: "Good Friday",
            party: "legalEntity",
            place: "GB",
          },
        ],
      },
    ]);
  });

  it("counts its Milestones out from where the Pay date landed, away from it", () => {
    // Picked Sunday 14 March lands Friday 12; Funding 3 days before is
    // Tuesday 9; the Report 2 days after is Sunday 14, moved to Monday 15.
    expect(
      datesOf(
        scheduleOn(
          offCycle("2027-03-14", {
            milestones: [funding, payDateMilestone, report],
          }),
        ),
      ),
    ).toEqual({
      Funding: ["2027-03-09", "2027-03-09"],
      "Pay date": ["2027-03-14", "2027-03-12"],
      Report: ["2027-03-14", "2027-03-15"],
    });
  });

  it("keeps its picked date in place of a pattern, and no Pay period", () => {
    const schedule = scheduleOn(
      offCycle("2027-03-13", { milestones: [funding, payDateMilestone] }),
    );
    expect(schedule).not.toHaveProperty("period");
    expect(schedule.inputs).toEqual({
      milestoneSetVersionId: "msv-1",
      payDate: "2027-03-13",
      parties: { legalEntity: gb, payrollProvider: gbProvider },
      workingWeeks: [{ country: "GB", days: [1, 2, 3, 4, 5] }],
    });
  });

  it("names a missing Country-year", () => {
    expect(
      calculateOffCycleSchedule(offCycle("2027-03-10", { held: ["GB 2026"] })),
    ).toEqual({
      kind: "unmade",
      reasons: [{ kind: "missing-country-year", country: "GB", year: 2027 }],
    });
  });

  it("names a missing Party", () => {
    expect(
      calculateOffCycleSchedule(
        offCycle("2027-03-10", {
          milestones: [
            milestone("Funding", "before", 3, ["provider"]),
            payDateMilestone,
          ],
          parties: {
            legalEntity: gb,
            account: null,
            payrollProvider: null,
            operationsTeam: null,
          },
        }),
      ),
    ).toEqual({
      kind: "unmade",
      reasons: [{ kind: "missing-party", party: "payrollProvider" }],
    });
  });

  it("is the same Schedule only for the same picked date", () => {
    const march = scheduleOn(offCycle("2027-03-13"));
    expect(sameSchedule(march, scheduleOn(offCycle("2027-03-13")))).toBe(true);
    // Both land on Friday 12, but were picked differently.
    expect(sameSchedule(march, scheduleOn(offCycle("2027-03-14")))).toBe(false);
  });

  it("is never the same Schedule as a Cycle's", () => {
    const cycle = scheduleOf(
      input({ structure: monthly({ kind: "last-day" }) }),
      "2027-03-01",
    );
    const off = scheduleOn(offCycle("2027-03-31"));
    expect(datesOf(off)).toEqual(datesOf(cycle));
    expect(sameSchedule(cycle, off)).toBe(false);
  });
});
