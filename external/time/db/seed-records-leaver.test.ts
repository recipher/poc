// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

// Seeded once a seeded Worker has left: Kenji Watanabe's Leaving date is
// 31 March 2027, the last day of his Leave year, so from 1 April the days
// he'd use in May of what that year carried come after it.

const owner = await testDb<DB>({ owner: true });

const today = "2027-04-01";
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const kenji = seededWorkers.find(({ name }) => name === "Kenji Watanabe")!;

/** What the seed warned of. */
let warned: string[];

beforeAll(async () => {
  await seedRecords(owner, today);
  warned = warn.mock.calls.map(([line]) => String(line));
});

describe("Time's seed, on 1 April 2027", () => {
  it("leaves nothing out", () => {
    expect(warned).toEqual([]);
  });

  it("gives Kenji Watanabe the Time off of his last Leave year, and none after his Leaving date", async () => {
    const theirs = await owner
      .selectFrom("timeOff")
      .select(["firstDay", "lastDay"])
      .where("workerId", "=", kenji.id)
      .orderBy("firstDay")
      .execute();
    expect(kenji.leavingDate).toBe("2027-03-31");
    expect(theirs).toEqual([{ firstDay: "2026-05-11", lastDay: "2026-05-18" }]);
  });
});
