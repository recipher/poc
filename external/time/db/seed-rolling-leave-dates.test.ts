// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addDays } from "../app/lib/days.ts";
import { localSeedOn } from "./seed.ts";
import type { DB } from "./types.ts";

// Leave in a Rolling period, seeded on other days than the e2e run's: it's
// dated from the day it runs, so nothing it asks for is refused, whatever
// weekday that is and wherever in the year.

const owner = await testDb<DB>({ owner: true });
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => warn.mockClear());

class Undo extends Error {}

/** What the whole seed on `today` left out and wrote, then undone. */
async function seededThen(today: string) {
  const wrote = { leave: 0, adjustments: 0 };
  await owner
    .transaction()
    .execute(async (trx) => {
      await localSeedOn(today)(trx as Kysely<DB>);
      wrote.leave = (
        await trx
          .selectFrom("timeOff")
          .innerJoin("types", "types.id", "timeOff.typeId")
          .select("timeOff.id")
          .where("types.name", "in", [
            "Carer’s leave",
            "Short-term care leave",
            "FMLA leave",
            "Prenatal leave",
          ])
          .where("timeOff.state", "=", "approved")
          .execute()
      ).length;
      wrote.adjustments = (
        await trx.selectFrom("rollingAdjustments").select("id").execute()
      ).length;
      throw new Undo();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Undo)) throw error;
    });
  return {
    ...wrote,
    leftOut: warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => /Rolling|Oliver's Adj|Marcus's|Policy/.test(line)),
  };
}

describe("Time's seeded leave in a Rolling period, on another day", () => {
  it.each([
    ["the first day of a year", "2027-01-01"],
    ["a day in a year's last week", "2026-12-24"],
    ["a leap day", "2028-02-29"],
    ["the end of March", "2027-03-31"],
    // Each month, as Annual leave is dated from the Leave year.
    ...Array.from({ length: 12 }, (_, at): [string, string] => [
      `month ${at + 1}`,
      `2027-${String(at + 1).padStart(2, "0")}-12`,
    ]),
    // Each weekday, as Working days are counted round weekends.
    ...Array.from({ length: 7 }, (_, at): [string, string] => [
      `weekday ${at + 1}`,
      addDays("2026-08-10", at),
    ]),
  ])("leaves nothing out on %s, %s", async (_, today) => {
    expect(await seededThen(today)).toEqual({
      leave: 9,
      adjustments: 1,
      leftOut: [],
    });
  });
});
