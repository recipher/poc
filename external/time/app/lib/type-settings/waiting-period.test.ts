import { expect, it, vi } from "vitest";

import { waitingPeriodSetting } from "./waiting-period";

const { form, rows, change } = waitingPeriodSetting;
const context = { unit: "days", newId: () => "new" } as const;

it.each([
  {
    name: "a Waiting period",
    slice: {
      waitingPeriod: { length: 3, unit: "months", variant: "creditedAtEnd" },
    } as const,
    sent: {
      waitingPeriod: "months",
      waitingPeriodLength: "3",
      waitingPeriodVariant: "creditedAtEnd",
    },
    row: {
      waitingPeriodLength: 3,
      waitingPeriodUnit: "months",
      waitingPeriodVariant: "creditedAtEnd",
    } as const,
    changed: {
      waitingPeriod: { length: 3, unit: "months", variant: "creditedAtEnd" },
    },
  },
  {
    name: "none over the layer above",
    slice: { waitingPeriod: "none" } as const,
    sent: { waitingPeriod: "none" },
    row: {
      waitingPeriodLength: 0,
      waitingPeriodUnit: null,
      waitingPeriodVariant: null,
    },
    changed: { waitingPeriod: "none" },
  },
  {
    name: "one left to the layer above",
    slice: {},
    sent: {},
    row: {
      waitingPeriodLength: null,
      waitingPeriodUnit: null,
      waitingPeriodVariant: null,
    },
    changed: {},
  },
])("sends, stores and records $name", ({ slice, sent, row, changed }) => {
  const issue = vi.fn();
  expect(form.write(slice, "days")).toEqual(sent);
  expect(form.read(sent, context, issue)).toEqual(slice);
  expect(rows.write(slice, "days")).toEqual(row);
  expect(rows.read(row, "days")).toEqual(slice);
  expect(change.write(slice, "days")).toEqual(changed);
  expect(change.read(changed)).toEqual(slice);
  expect(issue).not.toHaveBeenCalled();
});

it.each([
  [
    { waitingPeriod: "years" },
    [["waitingPeriod", "Choose none, months, weeks or days"]],
  ],
  [
    { waitingPeriod: "months", waitingPeriodLength: "0" },
    [
      ["waitingPeriodLength", expect.stringContaining("months")],
      ["waitingPeriodVariant", "Choose what happens during the Waiting period"],
    ],
  ],
])("refuses %o", (sent, said) => {
  const issue = vi.fn();
  form.read(sent, context, issue);
  expect(issue.mock.calls).toEqual(said);
});
