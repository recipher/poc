import { describe, expect, it } from "vitest";

import { fieldErrors, holidayInput } from "../data/holiday-input.server";
import { holidayCheckFor } from "./holiday-checks";

const year = 2026;

const valid = {
  name: "Christmas Day",
  date: "2026-12-25",
  observed: "",
};

/** What the server's schema says is wrong with `values`, with no Regions. */
function serverSays(values: Record<string, string>) {
  const parsed = holidayInput(year, []).safeParse({ ...values, regions: [] });
  return parsed.success ? {} : fieldErrors(parsed.error);
}

const each = <K extends keyof typeof valid>(key: K, values: string[]) =>
  values.map((value): [string, Partial<typeof valid>] => [
    `the ${key} ${JSON.stringify(value)}`,
    { [key]: value },
  ]);

const cases: [string, Partial<typeof valid>][] = [
  ["nothing wrong", {}],
  [
    "everything blank",
    Object.fromEntries(Object.keys(valid).map((key) => [key, ""])),
  ],
  ...each("name", [
    "   ",
    "x".repeat(100),
    "x".repeat(101),
    ` ${"x".repeat(100)} `,
  ]),
  ...each("date", [
    " 2026-12-25 ",
    "2026-02-30",
    "2026-13-01",
    "2027-01-01",
    "2025-12-31",
    "2026-1-1",
  ]),
  ...each("observed", [
    "2026-12-28",
    "2027-01-01",
    "2027-01-02",
    "2026-12-18",
    "2026-12-17",
    "2026-12-25",
    "2026-02-30",
    " ",
  ]),
  ["a far Observed date with no name", { name: "", observed: "2026-12-01" }],
  ["a far Observed date with no date", { date: "", observed: "2026-12-01" }],
  [
    "an Observed date with a date in another year",
    { date: "2027-12-25", observed: "2027-12-26" },
  ],
];

describe("the browser's checks on a Holiday", () => {
  it.each(cases)("agree with the server's for %s", (_, change) => {
    const values = { ...valid, ...change };

    expect(holidayCheckFor(year)(values)).toEqual(serverSays(values));
  });
});
