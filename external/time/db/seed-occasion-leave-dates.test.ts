// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addDays } from "../app/lib/days.ts";
import { seededLeaveOn } from "./seed-leave-dates.ts";
import type { DB } from "./types.ts";

// Leave for an Occasion and in a Rolling period, seeded on year-edge days and
// every weekday: dated from the day it runs, so nothing it asks for is
// refused (monthly checks are in `seed-rolling-leave-dates.test.ts`).

const owner = await testDb<DB>({ owner: true });
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => warn.mockClear());

describe("Time's seeded Occasion and Rolling leave, on edge dates and weekdays", () => {
  it.each([
    ["the first day of a year", "2027-01-01"],
    ["a day in a year's last week", "2026-12-24"],
    ["a leap day", "2028-02-29"],
    ["the end of March", "2027-03-31"],
    // Each weekday, as Working days are counted round weekends.
    ...Array.from({ length: 7 }, (_, at): [string, string] => [
      `weekday ${at + 1}`,
      addDays("2026-08-10", at),
    ]),
  ])("leaves nothing out on %s, %s", async (_, today) => {
    expect(await seededLeaveOn(owner, warn, today)).toEqual({
      occasions: 10,
      leave: 9,
      adjustments: 1,
      leftOut: [],
    });
  });
});
