// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver } from "../lib/policies.ts";
import { worker } from "../test/worker.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { remindTimesheets } from "./timesheet-reminders.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { decideAsShown } from "../../db/decide-as-shown.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const withUser = (name: string) => {
  const found = worker(name);
  return {
    ...found,
    user: { id: `auth0|${found.email}`, name: found.name, email: found.email },
  };
};
const inigo = withUser("Íñigo Fernández");
const oliver = withUser("Oliver Bennett");
const aoife = withUser("Aoife Byrne");
const camille = withUser("Camille Lefèvre");
const lotte = withUser("Lotte Peeters");
const thomas = withUser("Thomas Dubois");
// Optional.
const sanne = withUser("Sanne Visser");
// Left 31 March 2026.
const jose = withUser("José Alvarado");

let annual: { id: string };

/** The run at 12:05 UTC on `day`. */
const runOn = (day: string) =>
  remindTimesheets(db, new Date(`${day}T12:05:00Z`));

/** The `Timesheet missing` Events in the outbox. */
async function reminders() {
  const rows = await db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .where("detailType", "=", "Timesheet missing")
    .execute();
  return rows.map(
    ({ source, detail }) =>
      ({ source, ...(detail as object) }) as {
        source: string;
        id: string;
        by: unknown;
        workerId: string;
        dates: string[];
      },
  );
}

/** The dates of the `Timesheet missing` Events in the outbox for `who`. */
async function remindedOf(who: { id: string }) {
  return (await reminders())
    .filter(({ workerId }) => workerId === who.id)
    .map(({ dates }) => dates);
}

/** Saves `who`'s day on `date` as they would, at `now`. */
async function save(
  who: (typeof seededWorkers)[number] & { user: typeof alice },
  date: string,
  stretches: { start: string; end: string }[],
  version: number,
  now: Date,
  reason?: string,
) {
  const saved = await createTimesheetData(
    db,
    who.user,
    memoryPublisher(),
  ).saveDay(
    { workerId: who.id, date, stretches, notWorked: false, version, reason },
    now,
  );
  if (!saved.ok) throw new Error(`Refused: ${saved.failure}`);
}

/** Asks for Annual leave on `day` as `who`, on 1 June. */
async function asks(who: { id: string; user: typeof alice }, day: string) {
  const added = await createTimeOffData(
    db,
    who.user,
    memoryPublisher(),
  ).addTimeOff(
    {
      workerId: who.id,
      typeId: annual.id,
      firstDay: day,
      lastDay: day,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-06-01",
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

beforeAll(async () => {
  const policies = createPoliciesData(db, alice, memoryPublisher());
  for (const [country, timesheet] of [
    ["ES", { state: "required", from: "2026-06-01" }],
    ["GB", { state: "required", from: "2026-06-01" }],
    ["IE", { state: "required", from: "2026-06-01" }],
    ["FR", { state: "required", from: "2026-06-01" }],
    ["BE", { state: "required", from: "2026-06-01" }],
    ["HN", { state: "required", from: "2026-06-01" }],
    ["NL", { state: "optional" }],
  ] as const) {
    const added = await policies.addPolicy({
      country,
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error(`${country}'s Policy was refused`);
    const set = await policies.setTimesheet(added.value.id, timesheet);
    if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
  }
  const leave = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!leave.ok) throw new Error("Annual leave was refused");
  annual = leave.value;
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    annual.id,
    {
      approval: true,
      backdating: "unlimited",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    setUpDay,
  );
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", camille.id)
    .execute();
});

beforeEach(async () => {
  await db.deleteFrom("outbox").execute();
});

describe("Reminding a Worker of their Missing days", () => {
  it("reminds each Required Worker once, by System, of the Working days Missing in the 7 days gone, oldest first", async () => {
    // Saturday 20 June: Monday 15 to Friday 19 are gone, and 1 to 12 June
    // are Missing too, but older than the window.
    expect(await runOn("2026-06-20")).toBeGreaterThan(0);

    const events = await reminders();
    expect(events.filter(({ workerId }) => workerId === inigo.id)).toEqual([
      {
        source: "poc.time",
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: { id: "system", name: "System", email: "" },
        workerId: inigo.id,
        dates: [
          "2026-06-15",
          "2026-06-16",
          "2026-06-17",
          "2026-06-18",
          "2026-06-19",
        ],
      },
    ]);
    const workers = events.map(({ workerId }) => workerId);
    expect(new Set(workers).size).toBe(workers.length);
    expect(workers).toEqual(
      expect.arrayContaining([oliver.id, aoife.id, lotte.id, thomas.id]),
    );
  });

  it("never reminds a day twice, and takes a day only once it's Missing, at 12:00 UTC the day after", async () => {
    expect(await runOn("2026-06-20")).toBe(0);
    expect(await reminders()).toEqual([]);

    // Before noon on Tuesday 23 June, Monday 22 isn't Missing yet.
    await remindTimesheets(db, new Date("2026-06-23T11:59:00Z"));
    expect(await reminders()).toEqual([]);

    await runOn("2026-06-23");
    expect(await remindedOf(inigo)).toEqual([["2026-06-22"]]);
  });

  it("never reminds again a day reminded, then recorded, then emptied", async () => {
    const now = new Date("2026-06-23T13:00:00Z");
    await save(aoife, "2026-06-17", [{ start: "09:00", end: "17:00" }], 0, now);
    await save(aoife, "2026-06-17", [], 1, now, "Recorded on the wrong day");

    await runOn("2026-06-23");
    expect(await remindedOf(aoife)).toEqual([]);
  });

  it("reminds a day turned Missing inside the window by a Decline, never one older", async () => {
    const older = await asks(oliver, "2026-06-02");
    const inside = await asks(oliver, "2026-06-25");
    await runOn("2026-06-27");
    expect(await remindedOf(oliver)).toEqual([
      ["2026-06-23", "2026-06-24", "2026-06-26"],
    ]);
    await db.deleteFrom("outbox").execute();

    const approver = createTimeOffData(db, alice, memoryPublisher());
    for (const { id } of [older, inside]) {
      const declined = await decideAsShown(
        approver,
        { id, workerId: oliver.id, decision: "declined" },
        "2026-06-27",
      );
      if (!declined.ok) throw new Error(declined.failure);
    }
    await runOn("2026-06-27");
    expect(await remindedOf(oliver)).toEqual([["2026-06-25"]]);
  });

  it("reminds only the days of a Worker's employment", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-07-01" })
      .where("id", "=", lotte.id)
      .execute();
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-07-02" })
      .where("id", "=", thomas.id)
      .execute();

    await runOn("2026-07-04");
    expect(await remindedOf(lotte)).toEqual([
      ["2026-06-29", "2026-06-30", "2026-07-01"],
    ]);
    expect(await remindedOf(thomas)).toEqual([["2026-07-02", "2026-07-03"]]);
  });

  it("never reminds an Optional Worker, a leaver or an Archived Worker", async () => {
    await runOn("2026-07-11");
    const reminded = (await reminders()).map(({ workerId }) => workerId);

    expect(reminded).toContain(inigo.id);
    expect(reminded).not.toContain(sanne.id);
    expect(reminded).not.toContain(jose.id);
    expect(reminded).not.toContain(camille.id);
  });
});
