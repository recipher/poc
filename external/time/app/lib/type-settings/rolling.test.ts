import { expect, it } from "vitest";

import { rolling, type PerRolling } from "./rolling";

const newId = () => "id";

const inDays: PerRolling = {
  per: "rolling",
  unit: "days",
  allowance: 7.5,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: true,
};
const inHours: PerRolling = {
  per: "rolling",
  unit: "hours",
  allowance: 605,
  length: { count: 52, unit: "weeks" },
  runs: "forward",
  proRate: false,
};

it.each([
  [
    "days",
    inDays,
    {
      rollingAllowance: "7.5",
      rollingLength: "12",
      rollingLengthUnit: "months",
      rollingRuns: "backward",
      proRate: "on",
    },
    {
      rollingAllowance: "7.5",
      rollingAllowanceMinutes: null,
      rollingLength: 12,
      rollingLengthUnit: "months",
      rollingRuns: "backward",
      proRate: true,
    },
    {
      rolling: {
        unit: "days",
        allowance: 7.5,
        length: { count: 12, unit: "months" },
        runs: "backward",
        proRate: true,
      },
    },
  ],
  [
    "hours",
    inHours,
    {
      rollingAllowance: "10",
      rollingAllowanceMinutes: "5",
      rollingLength: "52",
      rollingLengthUnit: "weeks",
      rollingRuns: "forward",
    },
    {
      rollingAllowance: null,
      rollingAllowanceMinutes: 605,
      rollingLength: 52,
      rollingLengthUnit: "weeks",
      rollingRuns: "forward",
      proRate: false,
    },
    {
      rolling: {
        unit: "hours",
        allowanceMinutes: 605,
        length: { count: 52, unit: "weeks" },
        runs: "forward",
        proRate: false,
      },
    },
  ],
] as const)("keeps one in %s", (unit, slice, fields, row, change) => {
  expect(rolling.form.write(slice, unit)).toEqual(fields);
  expect(
    rolling.form.read(fields, { unit, newId }, (field) => expect.fail(field)),
  ).toEqual(slice);
  expect(rolling.rows.write(slice, unit)).toEqual(row);
  expect(rolling.rows.read(row, unit)).toEqual(slice);
  expect(rolling.change.write(slice, unit)).toEqual(change);
  expect(rolling.change.read(change)).toEqual(slice);
});

it("records no unit where it's left to the layers above, its amount in theirs", () => {
  const inherits = { ...inHours };
  delete inherits.unit;
  expect(rolling.change.write(inherits, "hours").rolling).toEqual({
    allowanceMinutes: 605,
    length: { count: 52, unit: "weeks" },
    runs: "forward",
    proRate: false,
  });
});

it("says what's wrong with each field", () => {
  const issues: [string, string][] = [];
  const read = (sent: Record<string, string>, unit?: "days") =>
    rolling.form.read(sent, { unit, newId }, (...issue) => issues.push(issue));
  read({});
  expect(issues).toEqual([
    ["unit", "Choose days, hours or calendar days"],
    [
      "rollingAllowance",
      "Give an Allowance in whole or half days, from 0 to 366",
    ],
    ["rollingLengthUnit", "Choose months or weeks"],
    [
      "rollingRuns",
      "Choose from the first day taken, or back from each day taken",
    ],
  ]);
  issues.length = 0;
  read(
    {
      rollingAllowance: "1",
      rollingLength: "13",
      rollingLengthUnit: "months",
      rollingRuns: "forward",
    },
    "days",
  );
  expect(issues).toEqual([
    ["rollingLength", "Give a whole number of months from 1 to 12"],
  ]);
});
