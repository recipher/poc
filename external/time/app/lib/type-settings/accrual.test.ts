import { expect, it, vi } from "vitest";

import { accrualSetting } from "./accrual";

const { form, rows, change } = accrualSetting;
const context = { unit: "days", newId: () => "new" } as const;

it("sends, stores and records a monthly Accrual and what pauses it, by id", () => {
  const slice = { accrual: "monthly", pausedBy: ["a", "b"] } as const;
  const given = { accrual: "monthly", pausedBy: ["b", "a"] } as const;
  const sent = {
    accrual: "monthly",
    "pausedBy.b": "on",
    "pausedBy.a": "on",
  };
  const row = { accrual: "monthly" as const, pausedBy: ["a", "b"] };
  const issue = vi.fn();
  expect(form.write(given, "days")).toEqual(sent);
  expect(form.read(sent, context, issue)).toEqual(slice);
  expect(rows.write(given, "days")).toEqual(row);
  expect(rows.read(row, "days")).toEqual(slice);
  expect(change.write(given, "days")).toEqual(slice);
  expect(change.read(slice)).toEqual(slice);
  expect(issue).not.toHaveBeenCalled();
});

it("leaves it to the layer above where nothing's said", () => {
  const none = { accrual: null, pausedBy: [] };
  expect(form.write({ accrual: null }, "days")).toEqual({});
  expect(form.read({}, context, vi.fn())).toEqual({});
  expect(rows.write({}, "days")).toEqual(none);
  expect(rows.read(none, "days")).toEqual({});
  expect(change.write({ accrual: null, pausedBy: [] }, "days")).toEqual({});
  expect(change.read({ allowance: 20 })).toEqual({});
});

it("refuses another Accrual", () => {
  const issue = vi.fn();
  form.read({ accrual: "yearly" }, context, issue);
  expect(issue.mock.calls).toEqual([["accrual", "Choose upfront or monthly"]]);
});

it("owns each pausing Type's field", () => {
  expect(form.owns("pausedBy.a")).toBe(true);
  expect(form.owns("protectedBy.a")).toBe(false);
});
