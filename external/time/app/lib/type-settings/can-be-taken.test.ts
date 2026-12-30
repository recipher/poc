import { expect, it, vi } from "vitest";

import { canBeTakenSetting } from "./can-be-taken";

const { form, rows, change } = canBeTakenSetting;
const context = { unit: "days", newId: () => "new" } as const;

it("sends, stores and records when leave can be taken, whatever the Accrual", () => {
  const slice = { canBeTaken: "nextYear" } as const;
  const issue = vi.fn();
  expect(form.write(slice, "days")).toEqual(slice);
  expect(form.read({ ...slice, accrual: "upfront" }, context, issue)).toEqual(
    slice,
  );
  expect(rows.write(slice, "days")).toEqual(slice);
  expect(rows.read(slice, "days")).toEqual(slice);
  expect(change.write(slice, "days")).toEqual(slice);
  expect(change.read(slice)).toEqual(slice);
  expect(issue).not.toHaveBeenCalled();
});

it("leaves it to the layer above where nothing's said", () => {
  expect(form.write({}, "days")).toEqual({});
  expect(form.read({}, context, vi.fn())).toEqual({});
  expect(rows.write({}, "days")).toEqual({ canBeTaken: null });
  expect(rows.read({ canBeTaken: null }, "days")).toEqual({});
  expect(change.write({ canBeTaken: null }, "days")).toEqual({});
  expect(change.read({ allowance: 20 })).toEqual({});
});

it("refuses any other choice", () => {
  const issue = vi.fn();
  form.read({ canBeTaken: "whenever" }, context, issue);
  expect(issue.mock.calls).toEqual([
    ["canBeTaken", "Choose as it’s earned, or from the next Leave year"],
  ]);
});
