import { expect, it, vi } from "vitest";

import { proRatingSetting } from "./pro-rating";

const { form, rows, change } = proRatingSetting;
const context = { unit: "days", newId: () => "new" } as const;

it.each([
  {
    slice: { proRate: true },
    sent: { proRateShown: "on", proRate: "on" },
    row: { proRate: true },
  },
  {
    slice: { proRate: false },
    sent: { proRateShown: "on" },
    row: { proRate: false },
  },
  { slice: {}, sent: {}, row: { proRate: null } },
])("sends, stores and records $slice", ({ slice, sent, row }) => {
  expect(form.write(slice, "days")).toEqual(sent);
  expect(form.read(sent, context, vi.fn())).toEqual(slice);
  expect(rows.write(slice, "days")).toEqual(row);
  expect(rows.read(row, "days")).toEqual(slice);
  expect(change.write(slice, "days")).toEqual(slice);
});

it("reads from a Change only that it isn't pro-rated", () => {
  expect(change.read({ proRate: false })).toEqual({ proRate: false });
  expect(change.read({ proRate: true })).toEqual({});
  expect(change.read({ allowance: 20 })).toEqual({});
});

it("leaves it to the layer above where the form doesn't show it", () => {
  expect(form.read({ proRate: "on" }, context, vi.fn())).toEqual({});
});
