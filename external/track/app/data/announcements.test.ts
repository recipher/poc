// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { type TrackEvent, trackSource } from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { testUser, trackDataOf } from "../test/data.ts";
import {
  offCycleEvent,
  offCycleRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// What Track announces through its outbox, for its pages to be nudged
// (ADR 0068): `Pay run added` and `Pay run changed` as Schedules arrive,
// `Milestone changed` and `Note added` as Administrators write, each
// published once its write commits. The subscriber drains what `receive`
// leaves, as these tests do.

const db = await testDb<DB>();

/**
 * A Pay run received from a Live Schedule, its `Pay run added` already
 * published: its id.
 */
async function aPayRun() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  await drained();
  return payRunOf(schedule.id);
}

/** The Events `publisher` published about the Pay run `payRunId`. */
function about(
  publisher: { published: TrackEvent[] },
  payRunId: string,
): TrackEvent[] {
  return publisher.published.filter(
    (event) => event.detail.payRunId === payRunId,
  );
}

describe("adding a Note", () => {
  it("announces Note added, named for the Note, by its Author", async () => {
    const payRunId = await aPayRun();
    const publisher = memoryPublisher<TrackEvent>();

    const added = await trackDataOf(db, { publisher }).addPayRunNote(payRunId, {
      text: "Bank confirmed",
    });

    expect(about(publisher, payRunId)).toEqual([
      {
        source: trackSource,
        detailType: "Note added",
        detail: {
          id: added.ok ? added.note.id : "",
          by: testUser,
          payRunId,
        },
      },
    ]);
  });
});

/** The first live Milestone of the Pay run `payRunId`: its id. */
async function firstMilestone(payRunId: string) {
  const payRun = await trackDataOf(db).readPayRun(payRunId);
  return payRun!.milestones[0]!.id;
}

describe("moving a Milestone", () => {
  it("announces Milestone changed, by the Administrator who moved it", async () => {
    const payRunId = await aPayRun();
    const milestoneId = await firstMilestone(payRunId);
    const publisher = memoryPublisher<TrackEvent>();

    await trackDataOf(db, { publisher }).moveMilestone(payRunId, milestoneId, {
      state: "in-progress",
    });

    expect(about(publisher, payRunId)).toEqual([
      {
        source: trackSource,
        detailType: "Milestone changed",
        detail: { id: expect.any(String), by: testUser, payRunId },
      },
    ]);
  });

  it("announces a reason edited without a change of state", async () => {
    const payRunId = await aPayRun();
    const milestoneId = await firstMilestone(payRunId);
    const track = trackDataOf(db);
    await track.moveMilestone(payRunId, milestoneId, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    const publisher = memoryPublisher<TrackEvent>();

    await trackDataOf(db, { publisher }).moveMilestone(payRunId, milestoneId, {
      state: "blocked",
      reason: "Waiting on the bank's sign-off",
    });

    expect(
      about(publisher, payRunId).map(({ detailType }) => detailType),
    ).toEqual(["Milestone changed"]);
  });

  it("announces nothing when nothing moved, or the move is refused", async () => {
    const payRunId = await aPayRun();
    const milestoneId = await firstMilestone(payRunId);
    const publisher = memoryPublisher<TrackEvent>();
    const track = trackDataOf(db, { publisher });

    await track.moveMilestone(payRunId, milestoneId, { state: "pending" });
    await track.moveMilestone(payRunId, milestoneId, { state: "blocked" });
    await trackDataOf(db, { grants: {}, publisher }).moveMilestone(
      payRunId,
      milestoneId,
      { state: "completed" },
    );
    await trackDataOf(db, { grants: {}, publisher }).addPayRunNote(payRunId, {
      text: "Not mine to add",
    });

    expect(about(publisher, payRunId)).toEqual([]);
  });
});

/** What `receive` left in the outbox, published to a `memoryPublisher`. */
async function drained() {
  const publisher = memoryPublisher<TrackEvent>();
  await drainOutbox(db, publisher);
  return publisher;
}

/** The Pay run made from the Schedule `scheduleId`: its id. */
async function payRunOf(scheduleId: string) {
  const track = trackDataOf(db);
  for (const { id } of await track.listPayRuns({ view: "all" })) {
    if ((await track.readPayRun(id))?.scheduleId === scheduleId) return id;
  }
  throw new Error("Not received");
}

describe("receiving a Schedule", () => {
  it("announces Pay run added, by System, for the Pay run it makes", async () => {
    await drained();
    const schedule = scheduleRecord({ payGroupId: testId("P") });

    await receive(db, scheduleEvent(schedule));

    const payRunId = await payRunOf(schedule.id);
    expect(about(await drained(), payRunId)).toEqual([
      {
        source: trackSource,
        detailType: "Pay run added",
        detail: {
          id: expect.any(String),
          by: { id: "system", name: "System", email: "" },
          payRunId,
        },
      },
    ]);
  });

  it("announces Pay run changed when a later version supersedes it", async () => {
    const schedule = scheduleRecord({ payGroupId: testId("P") });
    await receive(db, scheduleEvent(schedule));
    const payRunId = await payRunOf(schedule.id);
    await drained();

    await receive(
      db,
      scheduleEvent(
        scheduleRecord({
          ...schedule,
          id: testId("S"),
          number: 2,
          supersededScheduleId: schedule.id,
        }),
      ),
    );

    expect(
      about(await drained(), payRunId).map(({ detailType }) => detailType),
    ).toEqual(["Pay run changed"]);
  });

  it("announces nothing for the same Schedule again, an equal or late older version, or a Copy update", async () => {
    const payGroup = payGroupRecord({ legalEntityId: testId("N") });
    const offCycle = offCycleRecord({ payGroupId: payGroup.id });
    await receive(db, offCycleEvent("Off-cycle added", offCycle));
    const third = scheduleRecord({
      payGroupId: payGroup.id,
      offCycleId: offCycle.id,
      periodFirstDay: null,
      periodLastDay: null,
      number: 3,
    });
    await receive(db, scheduleEvent(third));
    const payRunId = await payRunOf(third.id);
    await drained();

    await receive(db, scheduleEvent(third));
    await receive(db, scheduleEvent({ ...third, id: testId("S") }));
    await receive(
      db,
      scheduleEvent(
        { ...third, id: testId("S"), number: 2 },
        "Schedule announced",
      ),
    );
    await receive(db, payGroupEvent("Pay group added", payGroup));
    await receive(
      db,
      offCycleEvent("Off-cycle archived", {
        ...offCycle,
        archived: true,
        version: offCycle.version + 1,
      }),
    );
    await receive(
      db,
      offCycleEvent("Off-cycle restored", {
        ...offCycle,
        version: offCycle.version + 2,
      }),
    );

    expect(about(await drained(), payRunId)).toEqual([]);
  });
});
