// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

// Seeded on a day when what's dated from today meets what's dated from
// the Leave year: on Monday 15 February 2027, 9 days ago is Saturday 6
// February, and the 2 Working days from it are the 8th and 9th, which
// Hannah Price has off as Annual leave from what she carried.

const owner = await testDb<DB>({ owner: true });

const today = "2027-02-15";
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const hannah = seededWorkers.find(({ name }) => name === "Hannah Price")!.id;

/** What the seed warned of. */
let warned: string[];

beforeAll(async () => {
  await seedRecords(owner, today);
  warned = warn.mock.calls.map(([line]) => String(line));
});

describe("Time's seed, on 15 February 2027", () => {
  it("leaves nothing out", () => {
    expect(warned).toEqual([]);
  });

  it("dates Hannah Price's Sickness a week earlier, clear of her Annual leave", async () => {
    const theirs = await owner
      .selectFrom("timeOff")
      .innerJoin("types", "types.id", "timeOff.typeId")
      .select(["types.name", "timeOff.firstDay", "timeOff.lastDay"])
      .where("timeOff.workerId", "=", hannah)
      .where("timeOff.firstDay", ">=", "2027-01-01")
      .orderBy("timeOff.firstDay")
      .execute();
    expect(theirs).toEqual([
      { name: "Sickness", firstDay: "2027-02-01", lastDay: "2027-02-02" },
      { name: "Annual leave", firstDay: "2027-02-05", lastDay: "2027-02-09" },
    ]);
  });
});
