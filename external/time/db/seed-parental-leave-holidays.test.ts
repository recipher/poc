// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { createTimeOffData } from "../app/data/time-off.server.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";

// Seeded on a day when Holidays fall inside the leave it books: from
// Saturday 19 December 2026, Ashley Nguyen's third Block starts on Monday
// 11 January and meets Martin Luther King Jr. Day, so ten Working days
// would end on 25 January, two days after her Window closes.

const today = "2026-12-19";
const { owner, warned } = await seededOn(today, seedRecords, seedParentalLeave);
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());
const ashley = seededWorkers.find(({ name }) => name === "Ashley Nguyen")!.id;

describe("Time's seeded parental leave, on 19 December 2026", () => {
  it("leaves nothing out", () => {
    expect(warned()).toEqual([]);
  });

  it("books Ashley Nguyen's last Block inside her extended Window, as many Working days as it still holds", async () => {
    const [arrival] = await timeOff.arrivals(ashley, today);
    expect(arrival).toMatchObject({ actualDate: "2025-11-29" });
    expect(arrival!.types[0]!.standing).toEqual([
      {
        firstDay: "2025-12-01",
        lastDay: "2025-12-26",
        startsAfternoon: false,
        endsMorning: false,
      },
      {
        firstDay: "2026-06-08",
        lastDay: "2026-06-22",
        startsAfternoon: false,
        endsMorning: false,
      },
      {
        firstDay: "2027-01-11",
        lastDay: "2027-01-22",
        startsAfternoon: false,
        endsMorning: false,
      },
    ]);
  });
});
