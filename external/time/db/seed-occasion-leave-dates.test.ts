// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addDays } from "../app/lib/days.ts";
import { localSeedOn } from "./seed.ts";
import type { DB } from "./types.ts";

// Leave for an Occasion, seeded on other days than the e2e run's: it's
// dated from the day it runs, so nothing it asks for is refused, whatever
// weekday that is and wherever in the year.

const owner = await testDb<DB>({ owner: true });
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => warn.mockClear());

class Undo extends Error {}

/** What the whole seed on `today` left out and wrote, then undone. */
async function seededThen(today: string) {
  let occasions = 0;
  await owner
    .transaction()
    .execute(async (trx) => {
      await localSeedOn(today)(trx as Kysely<DB>);
      occasions = (await trx.selectFrom("occasions").select("id").execute())
        .length;
      throw new Undo();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Undo)) throw error;
    });
  return {
    occasions,
    leftOut: warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => /Occasion|Íñigo|Policy/.test(line)),
  };
}

describe("Time's seeded leave for an Occasion, on another day", () => {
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
    expect(await seededThen(today)).toEqual({ occasions: 10, leftOut: [] });
  });
});
