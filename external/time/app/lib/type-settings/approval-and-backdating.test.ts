import { expect, it } from "vitest";

import { approvalAndBackdating as setting } from "./approval-and-backdating";

const context = { unit: "days", newId: () => "id" } as const;

/** What reading `sent` says is wrong, by field. */
function wrongWith(sent: Record<string, string>) {
  const issues: [string, string][] = [];
  setting.form.read(sent, context, (...issue) => issues.push(issue));
  return Object.fromEntries(issues.reverse());
}

it.each([
  [
    { approval: true, backdating: 7 },
    { approval: "on", backdating: "days", backdatingDays: "7" },
    { approval: true, backdating: "days", backdatingDays: 7 },
  ],
  [
    { approval: false, backdating: "unlimited" as const },
    { backdating: "unlimited" },
    { approval: false, backdating: "unlimited", backdatingDays: null },
  ],
] as const)("keeps %o", (slice, fields, held) => {
  expect(setting.form.write(slice, "days")).toEqual(fields);
  expect(
    setting.form.read(fields, context, (field) => expect.fail(field)),
  ).toEqual(slice);
  expect(setting.rows.write(slice, "days")).toEqual(held);
  expect(setting.rows.read(held, "days")).toEqual(slice);
  expect(setting.change.write(slice, "days")).toEqual(held);
  expect(setting.change.read(held)).toEqual(slice);
});

it("refuses no backdating, one it doesn't know, and days out of range", () => {
  const backdating = "Choose how far back it may be entered";
  expect(wrongWith({})).toEqual({ backdating });
  expect(wrongWith({ backdating: "weeks" })).toEqual({ backdating });
  expect(wrongWith({ backdating: "days", backdatingDays: "366" })).toEqual({
    backdatingDays: "Give a whole number of days from 1 to 365",
  });
});
