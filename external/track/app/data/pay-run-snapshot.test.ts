// @vitest-environment node
import { testDb } from "@poc/db/testing";
import {
  payRunAnnouncedDetail,
  payRunDetail,
  type PayRunRecord,
  type TrackEvent,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  milestones,
  offCycleEvent,
  offCycleRecord,
  scheduleEvent,
  scheduleRecord,
  supplementaryCycleEvent,
  supplementaryCycleRecord,
  testId,
} from "../test/events.ts";
import { announcePayRuns } from "./announce.server.ts";
import { receive } from "./receive.server.ts";

// The Pay run whole, as Track's Events carry it for other Apps' Copies: what each write announces, at a `version` that only climbs, and
// what `npm run announce` announces again (ADR 0045).

const db = await testDb<DB>();
/** Connections of its own, to hold and watch locks: `db` has only two. */
const owner = await testDb<DB>({ owner: true });
const track = trackDataOf(db);

/** What the outbox holds, in the order it was added, emptied. */
async function announced(): Promise<TrackEvent[]> {
  const publisher = memoryPublisher<TrackEvent>();
  await drainOutbox(db, publisher);
  return publisher.published;
}

/** The Pay run `event` carries. */
function payRunIn(event: TrackEvent | undefined): PayRunRecord {
  if (!event || !("payRun" in event.detail) || !event.detail.payRun) {
    throw new Error("It carries no Pay run");
  }
  return event.detail.payRun;
}

/** The one Event the outbox holds: its detail-type, and its Pay run. */
async function onlyAnnounced() {
  const events = await announced();
  expect(events).toHaveLength(1);
  return { detailType: events[0]!.detailType, payRun: payRunIn(events[0]) };
}

/** The Pay run a Regular cycle's Schedule makes, as announced. */
async function aRegularPayRun() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  return { schedule, payRun: (await onlyAnnounced()).payRun };
}

/** An Off-cycle's Schedule, the Off-cycle not yet received. */
function anOffCycle() {
  const payGroupId = testId("P");
  const offCycle = offCycleRecord({ payGroupId });
  const schedule = scheduleRecord({
    payGroupId,
    offCycleId: offCycle.id,
    periodFirstDay: null,
    periodLastDay: null,
  });
  return { offCycle, schedule };
}

/** The Pay run an Off-cycle's Schedule makes, as announced. */
async function anOffCyclePayRun() {
  const { offCycle, schedule } = anOffCycle();
  await receive(db, offCycleEvent("Off-cycle added", offCycle));
  await receive(db, scheduleEvent(schedule));
  return { offCycle, schedule, payRun: (await onlyAnnounced()).payRun };
}

/** Moves a Milestone, leaving its Event, and answers what it announced. */
async function moved(
  payRun: PayRunRecord,
  index: number,
  move: Parameters<typeof track.moveMilestone>[2],
) {
  const publisher = memoryPublisher<TrackEvent>();
  expect(
    await trackDataOf(db, { publisher }).moveMilestone(
      payRun.id,
      payRun.milestones[index]!.id,
      move,
    ),
  ).toEqual({ ok: true });
  expect(publisher.published).toHaveLength(1);
  return payRunIn(publisher.published[0]);
}

describe("the Pay run whole", () => {
  it("is on Pay run added, at version 1, its Milestones in order", async () => {
    const schedule = scheduleRecord({ payGroupId: testId("P") });

    await receive(db, scheduleEvent(schedule));

    const [event] = await announced();
    expect(event!.detailType).toBe("Pay run added");
    const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(payRunIn(event)).toEqual({
      id: ulid,
      payGroupId: schedule.payGroupId,
      cycleKind: "regular",
      payDate: "2027-01-29",
      status: "not-started",
      cycleArchived: false,
      milestones: [
        {
          id: ulid,
          name: "Inputs due",
          plannedDate: "2027-01-18",
          state: "pending",
          position: 0,
        },
        {
          id: ulid,
          name: "Payroll approved",
          plannedDate: "2027-01-25",
          state: "pending",
          position: 1,
        },
        {
          id: ulid,
          name: "Pay date",
          plannedDate: "2027-01-29",
          state: "pending",
          position: 2,
        },
      ],
      version: 1,
    });
    // As the receivers check it.
    expect(payRunDetail.safeParse(event!.detail).success).toBe(true);
  });

  it("is on Milestone changed, a version on each time, a reason's edit included", async () => {
    const { payRun } = await aRegularPayRun();

    const started = await moved(payRun, 0, { state: "in-progress" });
    const blocked = await moved(payRun, 1, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    const edited = await moved(payRun, 1, {
      state: "blocked",
      reason: "Still waiting",
    });

    expect(
      [started, blocked, edited].map(({ status, version }) => [
        status,
        version,
      ]),
    ).toEqual([
      ["in-progress", 2],
      ["blocked", 3],
      ["blocked", 4],
    ]);
    expect(edited.milestones.map(({ state }) => state)).toEqual([
      "in-progress",
      "blocked",
      "pending",
    ]);
    // Reasons stay in Track.
    expect(JSON.stringify(edited)).not.toContain("Still waiting");
  });

  it("keeps its version when a move changes nothing or is refused", async () => {
    const { payRun } = await aRegularPayRun();
    const [first] = payRun.milestones;

    await track.moveMilestone(payRun.id, first!.id, { state: "pending" });
    await track.moveMilestone(payRun.id, first!.id, { state: "blocked" });

    expect(await moved(payRun, 0, { state: "completed" })).toMatchObject({
      version: 2,
    });
  });

  it("gives each of two Milestones moved at once a version of its own, the higher one with both moves", async () => {
    const { payRun } = await aRegularPayRun();

    const publisher = memoryPublisher<TrackEvent>();
    const alice = trackDataOf(db, { publisher });

    await Promise.all([
      alice.moveMilestone(payRun.id, payRun.milestones[0]!.id, {
        state: "completed",
      }),
      alice.moveMilestone(payRun.id, payRun.milestones[1]!.id, {
        state: "in-progress",
      }),
    ]);

    const [first, second] = [...publisher.published, ...(await announced())]
      .map(payRunIn)
      .sort((a, b) => a.version - b.version);
    expect([first?.version, second?.version]).toEqual([2, 3]);
    expect(second!.milestones.map(({ state }) => state)).toEqual([
      "completed",
      "in-progress",
      "pending",
    ]);
  });

  it("is on Pay run changed once superseded, without the Milestones dropped", async () => {
    const { schedule, payRun } = await aRegularPayRun();
    await moved(payRun, 0, { state: "completed" });

    await receive(
      db,
      scheduleEvent({
        ...schedule,
        id: testId("S"),
        number: 2,
        payDate: "2027-01-28",
        milestones: [
          milestones[0]!,
          { ...milestones[2]!, position: 1, plannedDate: "2027-01-28" },
        ],
      }),
    );

    const changed = await onlyAnnounced();
    expect(changed).toMatchObject({
      detailType: "Pay run changed",
      payRun: {
        id: payRun.id,
        payDate: "2027-01-28",
        status: "in-progress",
        version: 3,
      },
    });
    expect(changed.payRun.milestones).toEqual([
      { ...payRun.milestones[0]!, state: "completed" },
      { ...payRun.milestones[2]!, position: 1, plannedDate: "2027-01-28" },
    ]);
  });
});

describe("an Off-cycle Archived or Restored", () => {
  it("announces its Pay run changed, by System, Cancelled then resumed, a version on each time", async () => {
    const { offCycle, payRun } = await anOffCyclePayRun();
    expect(payRun).toMatchObject({ cycleKind: "off-cycle", version: 1 });

    await receive(
      db,
      offCycleEvent("Off-cycle archived", {
        ...offCycle,
        archived: true,
        version: 2,
      }),
    );
    const cancelled = await announced();
    await receive(
      db,
      offCycleEvent("Off-cycle restored", { ...offCycle, version: 3 }),
    );
    const resumed = await announced();

    expect(cancelled).toMatchObject([
      {
        detailType: "Pay run changed",
        detail: {
          by: { id: "system" },
          payRunId: payRun.id,
          payRun: {
            ...payRun,
            status: "cancelled",
            cycleArchived: true,
            version: 2,
          },
        },
      },
    ]);
    expect(resumed).toMatchObject([
      {
        detailType: "Pay run changed",
        detail: { payRun: { ...payRun, version: 3 } },
      },
    ]);
  });

  it("announces nothing for a repeat, a late older Event or a rename, and a Completed Pay run as still Completed", async () => {
    const { offCycle, payRun } = await anOffCyclePayRun();
    const archived = { ...offCycle, archived: true, version: 3 };
    await receive(
      db,
      offCycleEvent("Off-cycle changed", {
        ...offCycle,
        name: "Correction",
        version: 2,
      }),
    );
    expect(await announced()).toEqual([]);
    await receive(db, offCycleEvent("Off-cycle archived", archived));
    await announced();

    await receive(db, offCycleEvent("Off-cycle archived", archived));
    await receive(db, offCycleEvent("Off-cycle added", offCycle));
    expect(await announced()).toEqual([]);

    await receive(
      db,
      offCycleEvent("Off-cycle restored", { ...offCycle, version: 4 }),
    );
    await announced();
    for (const index of [0, 1, 2]) {
      await moved(payRun, index, { state: "completed" });
    }
    await receive(
      db,
      offCycleEvent("Off-cycle archived", { ...archived, version: 5 }),
    );
    const { payRun: completed } = await onlyAnnounced();
    expect(completed).toMatchObject({
      status: "completed",
      cycleArchived: true,
    });
    expect(await announcedAgain(payRun.id)).toEqual(completed);
  });

  it("announces a Pay run made after its Off-cycle was Archived as Cancelled already", async () => {
    const { offCycle, schedule } = anOffCycle();
    await receive(
      db,
      offCycleEvent("Off-cycle announced", { ...offCycle, archived: true }),
    );

    await receive(db, scheduleEvent(schedule));

    expect(await onlyAnnounced()).toMatchObject({
      detailType: "Pay run added",
      payRun: { status: "cancelled", version: 1 },
    });
  });

  it("leaves the highest version Cancelled when it's Archived while its Schedule is still being taken in", async () => {
    const { offCycle, schedule } = anOffCycle();
    let taking = Promise.resolve();
    let archiving = Promise.resolve();

    // Holds the Schedule's transaction open once it has read the Off-cycle.
    await owner.transaction().execute(async (trx) => {
      await sql`lock table outbox in exclusive mode`.execute(trx);
      taking = receive(db, scheduleEvent(schedule));
      await waiting("relation");
      archiving = receive(
        db,
        offCycleEvent("Off-cycle announced", { ...offCycle, archived: true }),
      );
      // It waits for the Schedule, or would be done without it.
      await Promise.race([archiving, waiting("advisory")]);
    });
    await Promise.all([taking, archiving]);

    const last = (await announced())
      .map(payRunIn)
      .sort((a, b) => b.version - a.version)[0];
    expect(last).toMatchObject({ status: "cancelled", version: 2 });
  });
});

describe("a Supplementary cycle Archived or Restored", () => {
  /** A Supplementary cycle and two of its Schedules, a quarter apart. */
  function aSupplementaryCycle() {
    const payGroupId = testId("P");
    const cycle = supplementaryCycleRecord({ payGroupId });
    const quarter = { payGroupId, supplementaryCycleId: cycle.id };
    return {
      cycle,
      schedules: [
        scheduleRecord(quarter),
        scheduleRecord({
          ...quarter,
          periodFirstDay: "2027-04-01",
          periodLastDay: "2027-06-30",
          payDate: "2027-06-30",
        }),
      ],
    };
  }

  it("announces each of its Pay runs changed, by System, Archived then not, their status as it was", async () => {
    const { cycle, schedules } = aSupplementaryCycle();
    await receive(
      db,
      supplementaryCycleEvent("Supplementary cycle added", cycle),
    );
    for (const schedule of schedules) {
      await receive(db, scheduleEvent(schedule));
    }
    const payRuns = (await announced()).map(payRunIn);
    expect(payRuns).toHaveLength(2);

    await receive(
      db,
      supplementaryCycleEvent("Supplementary cycle archived", {
        ...cycle,
        archived: true,
        version: 2,
      }),
    );
    const archived = await announced();
    await receive(
      db,
      supplementaryCycleEvent("Supplementary cycle restored", {
        ...cycle,
        version: 3,
      }),
    );
    const restored = await announced();

    expect(archived.map(({ detailType }) => detailType)).toEqual([
      "Pay run changed",
      "Pay run changed",
    ]);
    expect(archived.map(({ detail }) => detail.by.id)).toEqual([
      "system",
      "system",
    ]);
    expect(archived.map(payRunIn)).toEqual(
      expect.arrayContaining(
        payRuns.map((run) => ({ ...run, cycleArchived: true, version: 2 })),
      ),
    );
    expect(restored.map(payRunIn)).toEqual(
      expect.arrayContaining(payRuns.map((run) => ({ ...run, version: 3 }))),
    );
  });

  it("announces nothing for a rename or a late older Event", async () => {
    const { cycle, schedules } = aSupplementaryCycle();
    await receive(db, scheduleEvent(schedules[0]!));
    await announced();

    await receive(
      db,
      supplementaryCycleEvent("Supplementary cycle changed", {
        ...cycle,
        name: "Commission",
        version: 2,
      }),
    );
    await receive(
      db,
      supplementaryCycleEvent("Supplementary cycle added", cycle),
    );

    expect(await announced()).toEqual([]);
  });

  it("announces a Pay run made after its cycle was Archived as Archived already", async () => {
    const { cycle, schedules } = aSupplementaryCycle();
    await receive(
      db,
      supplementaryCycleEvent("Supplementary cycle announced", {
        ...cycle,
        archived: true,
      }),
    );

    await receive(db, scheduleEvent(schedules[0]!));

    expect(await onlyAnnounced()).toMatchObject({
      detailType: "Pay run added",
      payRun: { status: "not-started", cycleArchived: true, version: 1 },
    });
  });
});

/** Waits until something in this database waits for a lock of `locktype`. */
const waiting = (locktype: "relation" | "advisory") =>
  vi.waitFor(async () => {
    const { rows } = await sql`
      select 1 from pg_locks
      where not granted and locktype = ${locktype}
        and database = (select oid from pg_database where datname = current_database())
    `.execute(owner);
    expect(rows).not.toEqual([]);
  });

/** What `npm run announce` announces of the Pay run `id` now. */
async function announcedAgain(id: string) {
  const bus = memoryPublisher<TrackEvent>();
  await announcePayRuns(db, bus);
  return payRunIn(bus.published.find((event) => event.detail.payRunId === id));
}

describe("npm run announce", () => {
  it("announces every Pay run once, by System, whole at its current version, Completed and Cancelled ones included, writing nothing", async () => {
    const { payRun: fresh } = await aRegularPayRun();
    const { payRun } = await aRegularPayRun();
    let completed = payRun;
    for (const index of [0, 1, 2]) {
      completed = await moved(payRun, index, { state: "completed" });
    }
    const { offCycle } = await anOffCyclePayRun();
    await receive(
      db,
      offCycleEvent("Off-cycle archived", {
        ...offCycle,
        archived: true,
        version: 2,
      }),
    );
    const { payRun: cancelled } = await onlyAnnounced();
    const everyId = (await track.listPayRuns({ view: "all" })).map(
      ({ id }) => id,
    );
    const bus = memoryPublisher<TrackEvent>();

    const count = await announcePayRuns(db, bus);

    expect(count).toBe(everyId.length);
    expect(bus.published.map(({ detail }) => detail.payRunId)).toEqual(
      [...everyId].sort(),
    );
    for (const event of bus.published) {
      expect(event).toMatchObject({
        source: "poc.track",
        detailType: "Pay run announced",
        detail: { by: { id: "system" }, payRunId: payRunIn(event).id },
      });
      expect(payRunAnnouncedDetail.safeParse(event.detail).success).toBe(true);
    }
    expect(bus.published.map(payRunIn)).toEqual(
      expect.arrayContaining([fresh, completed, cancelled]),
    );
    expect(completed).toMatchObject({ status: "completed", version: 4 });
    expect(cancelled).toMatchObject({ status: "cancelled", version: 2 });
    expect(await announced()).toEqual([]);
    expect(await announcedAgain(payRun.id)).toEqual(completed);
  });
});
