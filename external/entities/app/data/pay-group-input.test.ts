// @vitest-environment node
import { describe, expect, it } from "vitest";

import { checkPayGroup, payGroupFields } from "../lib/pay-group-checks";
import { fieldErrors } from "./legal-entity-input.server";
import { payGroupInput } from "./pay-group-input.server";

const monthly = {
  payGroupName: "Monthly",
  frequency: "monthly",
  ruleKind: "last-day",
};

const weekly = {
  payGroupName: "Weekly hourly",
  frequency: "weekly",
  periodStart: "2026-01-05",
  ruleKind: "weekday",
  ruleWeekday: "friday",
  ruleWeekdayPlacement: "first-after-end",
};

/** What the server's schema says is wrong with `values`, by field. */
function serverErrors(values: Record<string, string>) {
  const parsed = payGroupInput.safeParse(values);
  return parsed.success ? {} : fieldErrors(parsed.error, payGroupFields);
}

/** Expects the server's schema and the form's checks to say `errors`. */
function expectRefused(
  values: Record<string, string>,
  errors: Record<string, string>,
) {
  expect(serverErrors(values)).toEqual(errors);
  expect(checkPayGroup(values)).toEqual(errors);
}

/** Expects the server's schema and the form's checks to allow `values`. */
function expectAllowed(values: Record<string, string>) {
  expect(serverErrors(values)).toEqual({});
  expect(checkPayGroup(values)).toEqual({});
}

describe("payGroupInput", () => {
  it("reads a Monthly Pay group, trimming its name, with no period start", () => {
    expect(
      payGroupInput.parse({ ...monthly, payGroupName: "  Monthly " }),
    ).toEqual({
      name: "Monthly",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      payrollProviderId: null,
      milestoneSetId: null,
    });
  });

  it("reads its own Milestone set, trimmed, and none for blank, Default", () => {
    expect(
      payGroupInput.parse({
        ...monthly,
        milestoneSetId: " 01KJ4M8Z2B3W5Q6R7T8V9MS001 ",
      }).milestoneSetId,
    ).toBe("01KJ4M8Z2B3W5Q6R7T8V9MS001");
    expect(
      payGroupInput.parse({ ...monthly, milestoneSetId: "" }).milestoneSetId,
    ).toBeNull();
  });

  it("reads its own Payroll provider, trimmed, and none for blank, Same as legal entity", () => {
    expect(
      payGroupInput.parse({
        ...monthly,
        payGroupPayrollProviderId: " 01KJ4M8Z2B3W5Q6R7T8V9PP003 ",
      }).payrollProviderId,
    ).toBe("01KJ4M8Z2B3W5Q6R7T8V9PP003");
    expect(
      payGroupInput.parse({ ...monthly, payGroupPayrollProviderId: "" })
        .payrollProviderId,
    ).toBeNull();
  });

  it("reads a counted Pay group's period start and a weekday rule", () => {
    expect(payGroupInput.parse(weekly)).toEqual({
      name: "Weekly hourly",
      frequency: "weekly",
      periodStart: "2026-01-05",
      rule: {
        kind: "weekday",
        weekday: "friday",
        placement: "first-after-end",
      },
      payrollProviderId: null,
      milestoneSetId: null,
    });
  });

  it("reads N days and a day of the month as numbers", () => {
    expect(
      payGroupInput.parse({
        ...monthly,
        ruleKind: "days-after-end",
        ruleDays: " 3 ",
      }).rule,
    ).toEqual({ kind: "days-after-end", days: 3 });
    expect(
      payGroupInput.parse({
        ...monthly,
        ruleKind: "day-of-month",
        ruleDay: "25",
        ruleMonth: "following-month",
      }).rule,
    ).toEqual({ kind: "day-of-month", day: 25, month: "following-month" });
  });

  it("ignores a period start for a calendar frequency, and other kinds' parameters", () => {
    expect(
      payGroupInput.parse({
        ...monthly,
        periodStart: "2026-01-05",
        ruleDays: "3",
        ruleWeekday: "friday",
        ruleDay: "25",
      }),
    ).toMatchObject({ periodStart: null, rule: { kind: "last-day" } });
  });

  it.each([
    [
      "no name",
      { ...monthly, payGroupName: "  " },
      { payGroupName: "Enter a name" },
    ],
    [
      "a name over 100 characters",
      { ...monthly, payGroupName: "x".repeat(101) },
      { payGroupName: "Keep the name to 100 characters or fewer" },
    ],
    [
      "no Pay frequency",
      { ...monthly, frequency: "" },
      { frequency: "Choose a pay frequency" },
    ],
    [
      "an unknown Pay frequency",
      { ...monthly, frequency: "daily" },
      { frequency: "Choose a pay frequency" },
    ],
    [
      "no period start for a counted frequency",
      { ...weekly, periodStart: "" },
      { periodStart: "Choose the date a pay period starts" },
    ],
    [
      "a period start that's no date",
      { ...weekly, periodStart: "2026-02-30" },
      { periodStart: "Choose the date a pay period starts" },
    ],
    [
      "a Quarterly period start that isn't the 1st of a month",
      { ...monthly, frequency: "quarterly", periodStart: "2027-02-02" },
      {
        periodStart:
          "Choose the 1st of a month: a quarterly pay period starts on one",
      },
    ],
    [
      "no period start for an Annual Pay group",
      { ...monthly, frequency: "annually" },
      { periodStart: "Choose the date a pay period starts" },
    ],
    [
      "no Pay date rule",
      { ...monthly, ruleKind: "" },
      { ruleKind: "Choose a pay date rule" },
    ],
    [
      "a day of the month for a Weekly Pay group",
      {
        ...weekly,
        ruleKind: "day-of-month",
        ruleDay: "1",
        ruleMonth: "period-month",
      },
      {
        ruleKind:
          "A day of the month is for monthly, quarterly, half-yearly or annual pay groups only",
      },
    ],
    [
      "no weekday",
      { ...weekly, ruleWeekday: "" },
      { ruleWeekday: "Choose a weekday" },
    ],
    [
      "no weekday placement",
      { ...weekly, ruleWeekdayPlacement: "" },
      { ruleWeekdayPlacement: "Choose which one" },
    ],
    [
      "no day of the month",
      { ...monthly, ruleKind: "day-of-month", ruleMonth: "period-month" },
      { ruleDay: "Enter a day of the month from 1 to 31" },
    ],
    [
      "a day of the month past 31",
      {
        ...monthly,
        ruleKind: "day-of-month",
        ruleDay: "32",
        ruleMonth: "period-month",
      },
      { ruleDay: "Enter a day of the month from 1 to 31" },
    ],
    [
      "no month for a day of the month",
      { ...monthly, ruleKind: "day-of-month", ruleDay: "25" },
      { ruleMonth: "Choose which month" },
    ],
    [
      "no number of days",
      { ...monthly, ruleKind: "days-before-end" },
      { ruleDays: "Enter 1 to 31 days: no more than one monthly pay period" },
    ],
    [
      "a number of days that's no whole number",
      { ...monthly, ruleKind: "days-before-end", ruleDays: "2.5" },
      { ruleDays: "Enter 1 to 31 days: no more than one monthly pay period" },
    ],
    [
      "N days with no Pay frequency",
      { ...monthly, frequency: "", ruleKind: "days-before-end", ruleDays: "3" },
      { frequency: "Choose a pay frequency" },
    ],
    [
      "everything at once",
      { frequency: "weekly", ruleKind: "days-after-end", ruleDays: "8" },
      {
        payGroupName: "Enter a name",
        periodStart: "Choose the date a pay period starts",
        ruleDays: "Enter 1 to 7 days: no more than one weekly pay period",
      },
    ],
  ])("refuses %s, as the form's checks do", (_case, values, errors) => {
    expectRefused(values, errors);
  });

  it.each([
    ["weekly", "Weekly", 7, "weekly"],
    ["fortnightly", "Fortnightly", 14, "fortnightly"],
    ["four-weekly", "Four-weekly", 28, "four-weekly"],
    ["semi-monthly", "Semi-monthly", 15, "semi-monthly"],
    ["monthly", "Monthly", 31, "monthly"],
    ["quarterly", "Quarterly", 92, "quarterly"],
    ["half-yearly", "Half-yearly", 184, "half-yearly"],
    ["annually", "Annually", 366, "annual"],
  ])(
    "lets N run from 1 to %s's period length, and says why past it",
    (frequency, name, most, period) => {
      const values = (kind: string, days: number) => ({
        payGroupName: name,
        frequency,
        periodStart: "2026-02-01",
        ruleKind: kind,
        ruleDays: String(days),
      });
      const why = {
        ruleDays: `Enter 1 to ${most} days: no more than one ${period} pay period`,
      };
      for (const kind of ["days-before-end", "days-after-end"]) {
        expectAllowed(values(kind, 1));
        expectAllowed(values(kind, most));
        expectRefused(values(kind, 0), why);
        expectRefused(values(kind, most + 1), why);
      }
    },
  );

  it.each(["semi-monthly", "monthly"])(
    "needs no period start for %s",
    (frequency) => {
      expectAllowed({ ...monthly, frequency });
    },
  );

  it.each(["weekly", "fortnightly", "four-weekly", "semi-monthly"])(
    "refuses a day of the month for %s",
    (frequency) => {
      expectRefused(
        {
          ...weekly,
          frequency,
          ruleKind: "day-of-month",
          ruleDay: "1",
          ruleMonth: "period-month",
        },
        {
          ruleKind:
            "A day of the month is for monthly, quarterly, half-yearly or annual pay groups only",
        },
      );
    },
  );

  it.each(["quarterly", "half-yearly", "annually"])(
    "reads %s from a Period start on the 1st of a month, paid on a day of the month",
    (frequency) => {
      const values = {
        payGroupName: "Bonus",
        frequency,
        periodStart: "2027-04-01",
        ruleKind: "day-of-month",
        ruleDay: "25",
        ruleMonth: "following-month",
      };
      expectAllowed(values);
      expect(payGroupInput.parse(values)).toMatchObject({
        frequency,
        periodStart: "2027-04-01",
        rule: { kind: "day-of-month", day: 25, month: "following-month" },
      });
    },
  );

  it("allows a day of the month from 1 to 31", () => {
    for (const day of ["1", "31"]) {
      expectAllowed({
        ...monthly,
        ruleKind: "day-of-month",
        ruleDay: day,
        ruleMonth: "period-month",
      });
    }
  });
});
