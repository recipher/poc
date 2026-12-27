import { expect, it, vi } from "vitest";

import { allowanceSetting, storedUnitOf } from "./allowance";

const { form, rows, change } = allowanceSetting;
const newId = () => "new";

it.each([
  {
    unit: "days" as const,
    allowance: 22.5,
    sent: { allowance: "22.5" },
    row: { allowance: "22.5", allowanceMinutes: null },
    changed: { allowance: 22.5 },
  },
  {
    unit: "hours" as const,
    allowance: 605,
    sent: { allowance: "10", allowanceMinutes: "5" },
    row: { allowance: null, allowanceMinutes: 605 },
    changed: { allowance: null, allowanceMinutes: 605 },
  },
])(
  "sends, stores and records an Allowance in $unit",
  ({ unit, allowance, sent, row, changed }) => {
    const issue = vi.fn();
    expect(form.write({ allowance }, unit)).toEqual(sent);
    expect(form.read(sent, { unit, newId }, issue)).toEqual({ allowance });
    expect(rows.write({ allowance }, unit)).toEqual(row);
    expect(rows.read(row, unit)).toEqual({ allowance });
    expect(change.write({ allowance }, unit)).toEqual(changed);
    expect(change.read(changed)).toEqual({ allowance });
    expect(issue).not.toHaveBeenCalled();
  },
);

it.each([
  [
    "days" as const,
    { allowance: "1.3" },
    "Give an Allowance in whole or half days, from 0 to 366",
  ],
  [
    "days" as const,
    {},
    "Give an Allowance in whole or half days, from 0 to 366",
  ],
  [
    "hours" as const,
    { allowance: "1", allowanceMinutes: "60" },
    "Give an Allowance in whole hours and minutes, from 0 to 8784h",
  ],
])("refuses what isn't an Allowance in %s", (unit, sent, message) => {
  const issue = vi.fn();
  form.read(sent, { unit, newId }, issue);
  expect(issue.mock.calls).toEqual([["allowance", message]]);
});

it("reads a row that leaves its unit to the layers above in the unit it was stored in", () => {
  expect(storedUnitOf({ unit: null, allowance: null })).toBe("hours");
  expect(storedUnitOf({ unit: null, allowance: "20" })).toBe("days");
  expect(storedUnitOf({ unit: "hours", allowance: null })).toBe("hours");
  expect(storedUnitOf({ unit: "days", allowance: "20" })).toBe("days");
});
