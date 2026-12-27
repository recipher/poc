// @vitest-environment node
import { describe, expect, it } from "vitest";

import { readCarryOvers } from "../app/data/held-carry-overs.server.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";

// Seeded on the last day of a leap year: 365 days before 31 December 2028
// is 1 January 2028, a day after the Leave year the seed closes ended, so
// the go-live date goes back to 31 December 2027 for its Carry-overs to
// be made.

const today = "2028-12-31";
const { owner, warned } = await seededOn(today, seedRecords, seedParentalLeave);
const workerId = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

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
    expect(warned()).toEqual([]);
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
