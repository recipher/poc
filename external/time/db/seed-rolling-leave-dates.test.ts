// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededLeaveOn } from "./seed-leave-dates.ts";
import type { DB } from "./types.ts";

// Leave for an Occasion and in a Rolling period, seeded on each month of the
// year: dated from the day it runs, so nothing it asks for is refused,
// wherever in the year that is (edge dates and weekdays are in
// `seed-occasion-leave-dates.test.ts`).

const owner = await testDb<DB>({ owner: true });
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => warn.mockClear());

describe("Time's seeded Occasion and Rolling leave, across every month", () => {
  it.each(
    // Each month, as Annual leave is dated from the Leave year.
    Array.from({ length: 12 }, (_, at): [string, string] => [
      `month ${at + 1}`,
      `2027-${String(at + 1).padStart(2, "0")}-12`,
    ]),
  )("leaves nothing out on %s, %s", async (_, today) => {
    expect(await seededLeaveOn(owner, warn, today)).toEqual({
      occasions: 10,
      leave: 9,
      adjustments: 1,
      leftOut: [],
    });
  });
});
