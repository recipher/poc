import { expect, it } from "vitest";

import { arrival, type ArrivalRow, type PerArrival } from "./arrival";
import type { Fields } from "./setting";

const newId = () => "id";
const window = {
  opensWeeksBefore: 11,
  closes: { count: 1, unit: "years" },
} as const;
const windowFields = {
  windowOpensWeeks: "11",
  windowCloses: "1",
  windowClosesUnit: "years",
};
const windowHeld = {
  windowOpensWeeks: 11,
  windowCloses: 1,
  windowClosesUnit: "years",
  mostBlocks: null,
} as const;
const noAmounts = {
  arrivalAllowance: null,
  arrivalAllowanceMinutes: null,
  arrivalAllowanceSeveral: null,
  arrivalAllowanceSeveralMinutes: null,
};

const kept: [string, PerArrival, Fields, ArrivalRow, object][] = [
  [
    "one in weeks, with most Blocks",
    {
      per: "arrival",
      unit: "weeks",
      allowance: 12,
      allowanceForSeveral: 18,
      window,
      mostBlocks: 3,
    },
    {
      ...windowFields,
      arrivalUnit: "weeks",
      arrivalAllowance: "12",
      several: "on",
      arrivalAllowanceForSeveral: "18",
      blocksLimited: "on",
      mostBlocks: "3",
    },
    {
      ...windowHeld,
      ...noAmounts,
      arrivalAllowance: "12",
      arrivalAllowanceSeveral: "18",
      mostBlocks: 3,
    },
    {
      ...windowHeld,
      arrivalUnit: "weeks",
      arrivalAllowance: 12,
      arrivalAllowanceForSeveral: 18,
      mostBlocks: 3,
    },
  ],
  [
    "one in days",
    {
      per: "arrival",
      unit: "days",
      allowance: 10.5,
      allowanceForSeveral: null,
      window,
      mostBlocks: null,
    },
    { ...windowFields, arrivalUnit: "days", arrivalAllowance: "10.5" },
    { ...windowHeld, ...noAmounts, arrivalAllowance: "10.5" },
    {
      ...windowHeld,
      arrivalUnit: "days",
      arrivalAllowance: 10.5,
      arrivalAllowanceForSeveral: null,
    },
  ],
  [
    "one in hours, its Change saying days",
    {
      per: "arrival",
      unit: "hours",
      allowance: 605,
      allowanceForSeveral: 1210,
      window,
      mostBlocks: null,
    },
    {
      ...windowFields,
      arrivalUnit: "hours",
      arrivalAllowance: "10",
      arrivalAllowanceMinutes: "5",
      several: "on",
      arrivalAllowanceForSeveral: "20",
      arrivalAllowanceForSeveralMinutes: "10",
    },
    {
      ...windowHeld,
      ...noAmounts,
      arrivalAllowanceMinutes: 605,
      arrivalAllowanceSeveralMinutes: 1210,
    },
    {
      ...windowHeld,
      arrivalUnit: "days",
      arrivalAllowance: null,
      arrivalAllowanceForSeveral: null,
      arrivalAllowanceMinutes: 605,
      arrivalAllowanceForSeveralMinutes: 1210,
    },
  ],
  [
    "one in hours with no limit",
    {
      per: "arrival",
      unit: "hours",
      allowance: null,
      allowanceForSeveral: null,
      window,
      mostBlocks: null,
    },
    { ...windowFields, arrivalUnit: "hours", noLimit: "on" },
    { ...windowHeld, ...noAmounts },
    {
      ...windowHeld,
      arrivalUnit: "days",
      arrivalAllowance: null,
      arrivalAllowanceForSeveral: null,
      arrivalAllowanceMinutes: null,
      arrivalAllowanceForSeveralMinutes: null,
    },
  ],
];

it.each(kept)("keeps %s", (_what, slice, fields, row, change) => {
  const { unit } = slice;
  expect(arrival.form.write(slice, unit)).toEqual(fields);
  expect(
    arrival.form.read(fields, { unit, newId }, (field) => expect.fail(field)),
  ).toEqual(slice);
  expect(arrival.rows.write(slice, unit)).toEqual(row);
  expect(arrival.rows.read(row, unit)).toEqual(slice);
  expect(arrival.change.write(slice, unit)).toEqual(change);
  expect(arrival.change.read({ ...change })).toEqual(slice);
});

it("reads a Change from before there were most Blocks", () => {
  expect(
    arrival.change.read({
      arrivalUnit: "weeks",
      arrivalAllowance: 12,
      windowOpensWeeks: 0,
      windowCloses: 1,
      windowClosesUnit: "years",
    }),
  ).toEqual({
    per: "arrival",
    unit: "weeks",
    allowance: 12,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
    mostBlocks: null,
  });
});

it("takes its unit from arrivalUnit where the form sends no other", () => {
  const read = arrival.form.read(
    { ...windowFields, arrivalUnit: "weeks", arrivalAllowance: "12" },
    { unit: undefined, newId },
    (field) => expect.fail(field),
  );
  expect(read).toMatchObject({ unit: "weeks", allowance: 12 });
});

it("says what's wrong with each field", () => {
  const issues: [string, string][] = [];
  const read = (sent: Fields, unit?: "weeks" | "calendarDays") =>
    arrival.form.read(sent, { unit, newId }, (...issue) => issues.push(issue));
  read({ noLimit: "on" });
  expect(issues).toEqual([
    ["arrivalUnit", "Choose weeks, Working days, calendar days or hours"],
    ["windowClosesUnit", "Choose weeks, months or years"],
  ]);
  issues.length = 0;
  read(
    {
      ...windowFields,
      arrivalAllowance: "1.5",
      several: "on",
      arrivalAllowanceForSeveral: "2.5",
    },
    "calendarDays",
  );
  const wholeDays = "Give an Allowance in whole calendar days, from 0 to 366";
  expect(issues).toEqual([
    ["arrivalAllowance", wholeDays],
    ["arrivalAllowanceForSeveral", wholeDays],
  ]);
  issues.length = 0;
  read(
    {
      arrivalAllowance: "1.5",
      several: "on",
      windowOpensWeeks: "53",
      windowCloses: "19",
      windowClosesUnit: "years",
      blocksLimited: "on",
      mostBlocks: "100",
    },
    "weeks",
  );
  const wholeWeeks = "Give an Allowance in whole weeks, from 0 to 366";
  expect(issues).toEqual([
    ["arrivalAllowance", wholeWeeks],
    ["arrivalAllowanceForSeveral", wholeWeeks],
    ["windowOpensWeeks", "Give whole weeks from 0 to 52"],
    ["windowCloses", "Give the Window’s close, at most 18 years after"],
    ["mostBlocks", "Give a whole number of Blocks from 1 to 99"],
  ]);
});
