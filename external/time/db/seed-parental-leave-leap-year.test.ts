// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { readCarryOvers } from "../app/data/carry-overs.server.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

// Seeded on the last day of a leap year: 365 days before 31 December 2028
// is 1 January 2028, a day after the Leave year the seed closes ended, so
// the go-live date goes back to 31 December 2027 for its Carry-overs to
// be made.

const owner = await testDb<DB>({ owner: true });

const today = "2028-12-31";
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const workerId = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

/** What the seed warned of. */
let warned: string[];

beforeAll(async () => {
  await seedRecords(owner, today);
  await seedParentalLeave(owner, today);
  warned = warn.mock.calls.map(([line]) => String(line));
});

/** The Protected parts that kept days, of the Worker's Carry-over into 2028. */
async function protectedInto2028(name: string) {
  const carryOver = (await readCarryOvers(owner, [workerId(name)])).find(
    ({ anchor }) => anchor === "2028-01-01",
  )!;
  return (carryOver.parts ?? [])
    .filter(({ days }) => days > 0)
    .map(({ protectorName, days, useBy }) => [protectorName, days, useBy]);
}

describe("Time's seeded parental leave, on 31 December 2028", () => {
  it("leaves nothing out", () => {
    expect(warned).toEqual([]);
  });

  it("makes the Carry-overs of the Leave year that ended a leap year ago, keeping Emily Carter's and Jonas Weber's Protected days", async () => {
    expect(await protectedInto2028("Emily Carter")).toEqual([
      ["Maternity leave", 18, "2028-12-31"],
    ]);
    expect(await protectedInto2028("Jonas Weber")).toEqual([
      ["Sickness", 22, "2029-03-31"],
    ]);
  });
});
