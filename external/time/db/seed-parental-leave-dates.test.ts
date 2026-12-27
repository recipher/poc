// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { readCarryOvers } from "../app/data/held-carry-overs.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

// Seeded on a day other than the e2e run's: Arrivals are dated from the
// day the seed runs, and Emily Carter's leave and Jonas Weber's Sickness
// from the start of the Leave year, so their Protected days are made.

const owner = await testDb<DB>({ owner: true });

const today = "2027-02-10";
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());
const workerId = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

beforeAll(async () => {
  await seedRecords(owner, today);
  await seedParentalLeave(owner, today);
});

/** The Protected parts that kept days, of the Worker's Carry-over into 2027. */
async function protectedInto2027(name: string) {
  const carryOver = (await readCarryOvers(owner, [workerId(name)])).find(
    ({ anchor }) => anchor === "2027-01-01",
  )!;
  return (carryOver.parts ?? [])
    .filter(({ days }) => days > 0)
    .map(({ protectorName, days, useBy }) => [protectorName, days, useBy]);
}

describe("Time's seeded parental leave, on 10 February 2027", () => {
  it("dates Emily Carter's Maternity leave from the start of the Leave year, keeping her Protected days", async () => {
    const [arrival] = await timeOff.arrivals(workerId("Emily Carter"), today);
    expect(arrival).toMatchObject({
      expectedDate: "2026-11-10",
      actualDate: "2026-11-05",
    });
    expect(arrival!.types[0]!.standing).toEqual([
      {
        firstDay: "2026-10-13",
        lastDay: "2027-10-11",
        startsAfternoon: false,
        endsMorning: false,
      },
    ]);
    expect(await protectedInto2027("Emily Carter")).toEqual([
      ["Maternity leave", 18, "2027-12-31"],
    ]);
  });

  it("dates Jonas Weber's Sickness at the end of the year before, keeping his", async () => {
    expect(await protectedInto2027("Jonas Weber")).toEqual([
      ["Sickness", 22, "2028-03-31"],
    ]);
  });

  it("dates the other Arrivals from the day it runs, so their states hold", async () => {
    const [daniels] = await timeOff.arrivals(workerId("Daniel Okafor"), today);
    expect(daniels).toMatchObject({ actualDate: "2026-02-25" });
    expect(daniels!.types[0]!.standing.at(-1)).toEqual({
      firstDay: "2027-02-17",
      lastDay: "2027-02-23",
      startsAfternoon: false,
      endsMorning: false,
    });
    const [priyankas] = await timeOff.arrivals(
      workerId("Priyanka Nair"),
      today,
    );
    expect(priyankas).toMatchObject({
      kind: "placement",
      expectedDate: "2027-03-24",
    });
  });
});
