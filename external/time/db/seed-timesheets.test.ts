// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimesheetData } from "../app/data/timesheet.server.ts";
import { addDays, isoWeekdayOf } from "../app/lib/days.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import { seedTimesheets } from "./seed-timesheets.ts";
import type { DB } from "./types.ts";

// Time's seeded Timesheets, written through the Timesheet data
// module on the suite's fixed today, Monday 15 June 2026, as the e2e run
// seeds them, over the records `seedRecords` writes first.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";
/** Four Mondays before today: the Required date. */
const requiredFrom = "2026-05-18";
/** Past 12:00 UTC, so yesterday is over everywhere. */
const now = new Date(`${today}T13:00:00Z`);

const timesheets = createTimesheetData(owner, SYSTEM, memoryPublisher());
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

const workerId = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!.id;

const sanne = workerId("Sanne Visser");
const inigo = workerId("Íñigo Fernández");
const callum = workerId("Callum Reid");

const timesheetDays = () =>
  owner.selectFrom("timesheetDays").selectAll().orderBy("id").execute();

beforeAll(async () => {
  await seedRecords(owner, today);
  await seedTimesheets(owner, today);
});

describe("Time's seeded Timesheets", () => {
  it("makes Spain Required from four Mondays back, the Netherlands Optional and Acme Construction there Required, and nothing else", async () => {
    const setting = async (country: "ES" | "NL", accountId: string | null) =>
      (await policies.policyAt({ country, region: null, accountId }))
        ?.timesheet;

    expect(await setting("ES", null)).toEqual({
      state: "required",
      from: requiredFrom,
    });
    expect(await setting("NL", null)).toEqual({ state: "optional" });
    expect(await setting("NL", seededAccount("Acme Construction"))).toEqual({
      state: "required",
      from: requiredFrom,
    });
    const set = (await policies.policiesInUse()).filter(
      ({ timesheet, country }) =>
        country !== null && timesheet !== null && timesheet !== undefined,
    );
    expect(set).toHaveLength(3);
    expect((await policies.defaultPolicy()).timesheet).toEqual({
      state: "off",
    });
    expect(
      (await timesheets.access(workerId("Catalina Muñoz")))?.timesheet,
    ).toEqual({ state: "off" });
  });

  for (const [name, id, approver] of [
    ["Sanne Visser", sanne, "Priya Shah"],
    ["Íñigo Fernández", inigo, "Ravi Kumar"],
  ] as const) {
    describe(`${name}, Required`, () => {
      const sheet = () => timesheets.days(id, requiredFrom, addDays(today, -1));

      it("has two Missing days in the last 7, and one older", async () => {
        const missing = await timesheets.missingDays(id, now);

        expect(missing).toHaveLength(3);
        expect(missing[0]! <= addDays(today, -9)).toBe(true);
        for (const day of missing.slice(1)) {
          expect(day >= addDays(today, -6) && day <= addDays(today, -2)).toBe(
            true,
          );
        }
      });

      it("records mostly one Stretch, or two with a Break, a night shift, a Saturday and one Not worked day", async () => {
        const days = await sheet();
        const recorded = days.filter(({ stretches }) => stretches.length > 0);

        expect(recorded.length).toBeGreaterThanOrEqual(10);
        expect(recorded.some(({ stretches }) => stretches.length === 2)).toBe(
          true,
        );
        expect(
          recorded.filter(({ stretches }) =>
            stretches.some(({ start, end }) => end <= start),
          ),
        ).toHaveLength(1);
        expect(
          recorded.filter(
            ({ date, day }) =>
              isoWeekdayOf(date) === 6 && day.kind !== "working",
          ),
        ).toHaveLength(1);
        expect(days.filter(({ notWorked }) => notWorked)).toHaveLength(1);
      });

      it(`has one day Corrected by ${approver}, with a reason`, async () => {
        const changed = (await sheet()).filter(({ changed }) => changed);

        expect(changed).toHaveLength(1);
        expect(changed[0]!.corrections).toEqual([
          expect.objectContaining({
            by: expect.objectContaining({ name: approver }),
            reason: expect.any(String),
          }),
        ]);
        expect(changed[0]!.corrections[0]!.before.stretches).not.toEqual(
          changed[0]!.stretches,
        );
      });

      it("leaves a day of Time off unrecorded, and records a Half day of it with a morning Stretch", async () => {
        const days = await sheet();

        expect(
          days.some(
            ({ timeOff, stretches, notWorked }) =>
              timeOff.some(
                ({ half, state }) => half === null && state === "approved",
              ) &&
              stretches.length === 0 &&
              !notWorked,
          ),
        ).toBe(true);
        const half = days.find(({ timeOff }) =>
          timeOff.some(({ half }) => half === "afternoon"),
        );
        expect(half?.stretches).toHaveLength(1);
        expect(half!.stretches[0]!.end <= "13:00").toBe(true);
      });
    });
  }

  it("gives Callum Reid a recorded week, read-only now his Timesheet is Off", async () => {
    const monday = addDays(today, -7);
    const week = await timesheets.days(callum, monday, addDays(monday, 6));

    expect(
      week
        .filter(({ day }) => day.kind === "working")
        .map(({ stretches }) => stretches.length > 0),
    ).toEqual([true, true, true, true, true]);
    expect(await timesheets.access(callum)).toEqual({
      shown: true,
      writable: false,
      timesheet: { state: "off" },
    });
  });

  it("leaves nothing in the outbox", async () => {
    expect(await owner.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("adds nothing when run again", async () => {
    const before = await timesheetDays();

    await seedTimesheets(owner, addDays(today, 7));

    expect(await timesheetDays()).toEqual(before);
  });
});
