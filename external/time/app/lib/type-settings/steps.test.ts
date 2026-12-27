import { expect, it, vi } from "vitest";

import type { Steps } from "../steps";
import { stepsSetting } from "./steps";

const { form, rows, change } = stepsSetting;
const newId = () => "new";

it.each<{
  unit: "days" | "hours";
  allowance: number;
  steps: Steps;
  sent: { steps: string; stepsCountFrom: string };
  row: Parameters<typeof rows.read>[0];
  changed: Record<string, unknown>;
}>([
  {
    unit: "days",
    allowance: 20,
    steps: {
      countFrom: "next",
      list: [
        { months: 18, allowance: 22.5 },
        { months: 60, allowance: 25 },
      ],
    },
    sent: {
      steps:
        '[{"years":"1","months":"6","allowance":"22.5"},{"years":"5","months":"0","allowance":"25"}]',
      stepsCountFrom: "next",
    },
    row: {
      stepsCountFrom: "next",
      steps: [
        { months: 18, allowance: "22.5", allowanceMinutes: null },
        { months: 60, allowance: "25", allowanceMinutes: null },
      ],
    },
    changed: {
      steps: {
        countFrom: "next",
        list: [
          { months: 18, allowance: 22.5 },
          { months: 60, allowance: 25 },
        ],
      },
    },
  },
  {
    unit: "hours",
    allowance: 600,
    steps: { countFrom: "reachedIn", list: [{ months: 12, allowance: 605 }] },
    sent: {
      steps:
        '[{"years":"1","months":"0","allowance":"10","allowanceMinutes":"5"}]',
      stepsCountFrom: "reachedIn",
    },
    row: {
      stepsCountFrom: "reachedIn",
      steps: [{ months: 12, allowance: null, allowanceMinutes: 605 }],
    },
    changed: {
      steps: {
        countFrom: "reachedIn",
        list: [{ months: 12, allowanceMinutes: 605 }],
      },
    },
  },
])(
  "sends, stores and records Steps in $unit",
  ({ unit, allowance, steps, sent, row, changed }) => {
    const issue = vi.fn();
    expect(form.write({ steps }, unit)).toEqual(sent);
    expect(form.read(sent, { unit, allowance, newId }, issue)).toEqual({
      steps,
    });
    expect(rows.write({ steps }, unit)).toEqual(row);
    expect(rows.read(row, unit)).toEqual({ steps });
    expect(change.write({ steps }, unit)).toEqual(changed);
    expect(change.read(changed)).toEqual({ steps });
    expect(issue).not.toHaveBeenCalled();
  },
);

it("says none as an empty list in a form, and leaves it out of rows and Changes", () => {
  expect(form.write({}, "days")).toEqual({ steps: "[]" });
  expect(form.read({ steps: "[]" }, { unit: "days", newId }, vi.fn())).toEqual(
    {},
  );
  expect(rows.write({}, "days")).toEqual({ stepsCountFrom: null, steps: [] });
  expect(rows.read({ stepsCountFrom: null, steps: [] }, "days")).toEqual({});
  expect(change.write({}, "days")).toEqual({});
  expect(change.read({ allowance: 20 })).toEqual({});
});

it("puts Steps sent in any order in order of service, from the default Leave year", () => {
  const issue = vi.fn();
  const steps =
    '[{"years":"5","allowance":"25"},{"months":"6","allowance":"22"}]';
  expect(
    form.read({ steps }, { unit: "days", allowance: 20, newId }, issue),
  ).toEqual({
    steps: {
      countFrom: "reachedIn",
      list: [
        { months: 6, allowance: 22 },
        { months: 60, allowance: 25 },
      ],
    },
  });
  expect(issue).not.toHaveBeenCalled();
});

it("reads no Steps from rows in the other unit", () => {
  expect(
    rows.read(
      {
        stepsCountFrom: "next",
        steps: [{ months: 12, allowance: "25", allowanceMinutes: null }],
      },
      "hours",
    ),
  ).toEqual({});
});

it.each([
  ["nonsense", [["steps", "List each Step’s Length of service and Allowance"]]],
  ["[null]", [["steps", "List each Step’s Length of service and Allowance"]]],
  [
    '[{"years":1,"allowance":"25"}]',
    [["steps", "List each Step’s Length of service and Allowance"]],
  ],
  [
    '[{"years":"1","allowance":"25.2"}]',
    [["steps.0", "Give an Allowance in whole or half days, from 0 to 366"]],
  ],
  ['[{"years":"51","allowance":"25"}]', [["steps.0", "1 month to 50 years"]]],
  [
    '[{"years":"1","allowance":"25"},{"months":"12","allowance":"26"}]',
    [["steps.1", "There’s already a Step at 1 year"]],
  ],
  [
    '[{"years":"2","allowance":"25"},{"years":"1","allowance":"26"}]',
    [["steps.0", "More than the 26 days before it"]],
  ],
  [
    '[{"years":"1","allowance":"20"}]',
    [
      ["steps.0", "More than the 20 days before it"],
      [
        "allowance",
        "Give less than its first Step, 20 days at 1 year, or change its Steps first",
      ],
    ],
  ],
])("refuses the Steps %s", (steps, said) => {
  const issue = vi.fn();
  form.read({ steps }, { unit: "days", allowance: 20, newId }, issue);
  expect(issue.mock.calls).toEqual(said);
});

it("owns the errors of its lines, not the Allowance's", () => {
  expect(["steps", "stepsCountFrom", "steps.0"].every(form.owns)).toBe(true);
  expect(form.owns("allowance")).toBe(false);
});
