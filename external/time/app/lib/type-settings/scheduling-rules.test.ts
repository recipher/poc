import { expect, it, vi } from "vitest";

import type { SchedulingRule } from "../scheduling";
import { schedulingRulesSetting } from "./scheduling-rules";

const { form, rows, change } = schedulingRulesSetting;
const context = { unit: "days", newId: () => "new" } as const;

const season = { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } };
const schedulingRules: SchedulingRule[] = [
  {
    kind: "requirement",
    id: "r",
    length: { amount: 3, unit: "weeks" },
    season,
  },
  { kind: "total", id: "t", length: { amount: 20, unit: "days" } },
  { kind: "mostInOneBlock", length: { amount: 10.5, unit: "days" } },
  { kind: "notice", length: { amount: 3, unit: "months" }, tiedTo: "r" },
];

it("sends, stores and records the rules, in order", () => {
  const issue = vi.fn();
  const sent = {
    schedulingRules:
      '[{"kind":"requirement","id":"r","length":{"amount":3,"unit":"weeks"},"season":{"from":{"day":1,"month":5},"to":{"day":30,"month":9}}},' +
      '{"kind":"total","id":"t","length":{"amount":20,"unit":"days"}},' +
      '{"kind":"mostInOneBlock","length":{"amount":10.5,"unit":"days"}},' +
      '{"kind":"notice","length":{"amount":3,"unit":"months"},"tiedTo":"r"}]',
  };
  const stored = [
    {
      position: 0,
      kind: "requirement" as const,
      length: "3",
      lengthUnit: "weeks" as const,
      id: "r",
      seasonFromDay: 1,
      seasonFromMonth: 5,
      seasonToDay: 30,
      seasonToMonth: 9,
    },
    {
      position: 1,
      kind: "total" as const,
      length: "20",
      lengthUnit: "days" as const,
      id: "t",
    },
    {
      position: 2,
      kind: "mostInOneBlock" as const,
      length: "10.5",
      lengthUnit: "days" as const,
    },
    {
      position: 3,
      kind: "notice" as const,
      length: "3",
      lengthUnit: "months" as const,
      tiedTo: "r",
    },
  ];
  expect(form.write({ schedulingRules }, "days")).toEqual(sent);
  expect(form.read(sent, context, issue)).toEqual({ schedulingRules });
  expect(rows.write({ schedulingRules }, "days")).toEqual({ rules: stored });
  expect(rows.read({ rules: [...stored].reverse() }, "days")).toEqual({
    schedulingRules,
  });
  expect(change.write({ schedulingRules }, "days")).toEqual({
    schedulingRules,
  });
  expect(change.read({ schedulingRules })).toEqual({ schedulingRules });
  expect(issue).not.toHaveBeenCalled();
});

it("leaves out none, and reads none from a Change without them", () => {
  expect(form.write({}, "days")).toEqual({});
  expect(form.read({}, context, vi.fn())).toEqual({});
  expect(rows.write({}, "days")).toEqual({ rules: [] });
  expect(rows.read({ rules: [] }, "days")).toEqual({});
  expect(change.write({ schedulingRules: [] }, "days")).toEqual({});
  expect(change.read({ allowance: 20 })).toEqual({});
});

it("gives a new Requirement an id", () => {
  const sent = {
    schedulingRules:
      '[{"kind":"requirement","length":{"amount":1,"unit":"weeks"}}]',
  };
  expect(form.read(sent, context, vi.fn())).toEqual({
    schedulingRules: [
      { kind: "requirement", id: "new", length: { amount: 1, unit: "weeks" } },
    ],
  });
});

it("drops the notice tied to a Requirement that's gone", () => {
  const orphan = { schedulingRules: schedulingRules.slice(3) };
  const sent = { schedulingRules: JSON.stringify(orphan.schedulingRules) };
  expect(form.read(sent, context, vi.fn())).toEqual({});
  expect(rows.write(orphan, "days")).toEqual({ rules: [] });
  expect(change.write(orphan, "days")).toEqual({});
});

const length =
  "Give each rule a length: whole or half days from 0.5 to 366, or whole weeks from 1 to 52; notice in whole days, weeks, or months from 1 to 12";
it.each([
  ["nonsense", length],
  ['{"kind":"total"}', length],
  ['[{"kind":"total","id":"t","length":{"amount":1,"unit":"months"}}]', length],
  ['[{"kind":"shortestBlock","length":{"amount":1.5,"unit":"weeks"}}]', length],
  [
    '[{"kind":"total","id":"t","length":{"amount":1,"unit":"weeks"},"season":{"from":{"day":1,"month":5},"to":{"day":2,"month":5}}}]',
    length,
  ],
  [
    '[{"kind":"notice","length":{"amount":1,"unit":"weeks"}},{"kind":"notice","length":{"amount":2,"unit":"weeks"}}]',
    "A Type has one Total, one Most in one Block, one Shortest Block, one Notice for any Time off and one Notice for each Requirement at most",
  ],
])("refuses the rules %s", (sent, message) => {
  const issue = vi.fn();
  form.read({ schedulingRules: sent }, context, issue);
  expect(issue.mock.calls).toEqual([["schedulingRules", message]]);
});
