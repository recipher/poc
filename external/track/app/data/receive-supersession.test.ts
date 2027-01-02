// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { ScheduleMilestone, TrackEvent } from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  milestones,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// A later Schedule version of a schedule key Track holds a Pay run for
// supersedes it in place, read back through Track's data as an
// Administrator sees it.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** A Pay group received into Track's Copies, and a Schedule of it. */
async function firstVersion(changes: Parameters<typeof scheduleRecord>[0]) {
  await receive(
    db,
    payGroupEvent(
      "Pay group added",
      payGroupRecord({ id: changes.payGroupId, legalEntityId: testId("N") }),
    ),
  );
  const schedule = scheduleRecord(changes);
  await receive(db, scheduleEvent(schedule));
  const [listed] = (await track.listPayRuns()).filter(
    ({ payGroup }) => payGroup.id === changes.payGroupId,
  );
  return { schedule, payRunId: listed!.id };
}

/** Schedule version `number` of `schedule`'s key, with `milestones`. */
function laterVersion(
  schedule: ReturnType<typeof scheduleRecord>,
  number: number,
  changes: Partial<ReturnType<typeof scheduleRecord>> = {},
) {
  return scheduleRecord({
    ...schedule,
    id: testId("S"),
    number,
    supersededScheduleId: schedule.id,
    ...changes,
  });
}

/** The Pay run `id`'s live Milestones, as `[name, plannedDate, state]`. */
async function milestonesOf(id: string) {
  const payRun = await track.readPayRun(id);
  return payRun!.milestones.map(({ name, plannedDate, state }) => [
    name,
    plannedDate,
    state,
  ]);
}

/** `milestones`, each planned `days` later. */
function moved(from: ScheduleMilestone[], days: number) {
  return from.map((milestone) => {
    const date = new Date(`${milestone.plannedDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return { ...milestone, plannedDate: date.toISOString().slice(0, 10) };
  });
}

/**
 * Forgets the Parties of the Pay run `payRunId`'s Milestones, or only of
 * the one named `name`, as if Track took them in before it kept Parties.
 */
async function withoutParties(payRunId: string, name?: string) {
  let forgotten = db
    .updateTable("payRunMilestones")
    .set({ parties: null })
    .where("payRunId", "=", payRunId);
  if (name !== undefined) forgotten = forgotten.where("name", "=", name);
  await forgotten.execute();
}

/**
 * All Track holds of the Pay run `payRunId`: its rows whole, with the
 * versions and updated times no page shows, its Superseded snapshots, its
 * History and the Events it has put in the outbox.
 */
async function stored(payRunId: string) {
  const publisher = memoryPublisher<TrackEvent>();
  await drainOutbox(db, publisher);
  published.push(...publisher.published);
  return {
    payRun: await db
      .selectFrom("payRuns")
      .selectAll()
      .where("id", "=", payRunId)
      .executeTakeFirstOrThrow(),
    milestones: await db
      .selectFrom("payRunMilestones")
      .selectAll()
      .where("payRunId", "=", payRunId)
      .orderBy("removed")
      .orderBy("position")
      .execute(),
    snapshots: await db
      .selectFrom("payRunVersions")
      .selectAll()
      .where("payRunId", "=", payRunId)
      .orderBy("scheduleNumber")
      .execute(),
    history: await track.readPayRunHistory(payRunId),
    events: published.filter(({ detail }) => detail.payRunId === payRunId),
  };
}

/** Every Event `stored` has drained from the outbox. */
const published: TrackEvent[] = [];

describe("a higher Schedule version", () => {
  it("updates the same Pay run in place, carrying each Milestone's progress to its new planned date", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const [inputs, approved, payDate] = (await track.readPayRun(payRunId))!
      .milestones;
    await track.moveMilestone(payRunId, inputs!.id, { state: "completed" });
    await track.moveMilestone(payRunId, approved!.id, {
      state: "blocked",
      reason: "Waiting on the client",
    });
    await track.moveMilestone(payRunId, payDate!.id, { state: "in-progress" });

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, {
          payDate: "2027-01-28",
          milestones: moved(milestones, -1),
        }),
      ),
    );

    const payRun = await track.readPayRun(payRunId);
    expect(payRun).toMatchObject({ scheduleNumber: 2, payDate: "2027-01-28" });
    expect(payRun!.milestones).toEqual([
      expect.objectContaining({
        id: inputs!.id,
        plannedDate: "2027-01-17",
        state: "completed",
        completedAt: expect.any(String),
      }),
      expect.objectContaining({
        id: approved!.id,
        plannedDate: "2027-01-24",
        state: "blocked",
        reason: "Waiting on the client",
      }),
      expect.objectContaining({
        id: payDate!.id,
        plannedDate: "2027-01-28",
        state: "in-progress",
      }),
    ]);
    expect(
      (await track.listPayRuns()).filter(
        ({ payGroup }) => payGroup.id === schedule.payGroupId,
      ),
    ).toEqual([expect.objectContaining({ id: payRunId })]);
  });

  it("carries progress by Milestone role, then by name in any case, each earlier Milestone at most once", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const [inputs, approved] = (await track.readPayRun(payRunId))!.milestones;
    await track.moveMilestone(payRunId, inputs!.id, { state: "completed" });
    await track.moveMilestone(payRunId, approved!.id, {
      state: "skipped",
      reason: "Approved by phone",
    });

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, {
          milestones: [
            // Renamed, but the same role.
            { ...milestones[0]!, name: "Client inputs" },
            // The same role again: the earlier one is taken.
            { ...milestones[0]!, position: 1, name: "More inputs" },
            // No role: by name, trimmed and in any case.
            { ...milestones[1]!, position: 2, name: "  PAYROLL Approved " },
            { ...milestones[2]!, position: 3 },
          ],
        }),
      ),
    );

    const payRun = await track.readPayRun(payRunId);
    expect(
      payRun!.milestones.map(({ id, name, state, reason }) => [
        id,
        name,
        state,
        reason,
      ]),
    ).toEqual([
      [inputs!.id, "Client inputs", "completed", null],
      [expect.not.stringMatching(inputs!.id), "More inputs", "pending", null],
      [approved!.id, "  PAYROLL Approved ", "skipped", "Approved by phone"],
      [expect.any(String), "Pay date", "pending", null],
    ]);
  });

  it("matches the Pay date's own Milestone first, whatever its name", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const payDate = (await track.readPayRun(payRunId))!.milestones[2]!;
    await track.moveMilestone(payRunId, payDate.id, { state: "completed" });

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, {
          milestones: [{ ...milestones[2]!, position: 0, name: "Payday" }],
        }),
      ),
    );

    expect((await track.readPayRun(payRunId))!.milestones).toEqual([
      expect.objectContaining({
        id: payDate.id,
        name: "Payday",
        state: "completed",
      }),
    ]);
  });

  it("starts a new Milestone Pending, reopening a Completed Pay run", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    for (const { id } of (await track.readPayRun(payRunId))!.milestones) {
      await track.moveMilestone(payRunId, id, { state: "completed" });
    }
    expect(await track.readPayRun(payRunId)).toMatchObject({
      status: "completed",
    });

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, {
          milestones: [
            ...milestones,
            {
              position: 3,
              name: "Payslips sent",
              side: "after",
              plannedDate: "2027-01-30",
              role: null,
              parties: [],
            },
          ],
        }),
      ),
    );

    const payRun = await track.readPayRun(payRunId);
    expect(payRun).toMatchObject({ status: "in-progress" });
    expect(await milestonesOf(payRunId)).toEqual([
      ["Inputs due", "2027-01-18", "completed"],
      ["Payroll approved", "2027-01-25", "completed"],
      ["Pay date", "2027-01-29", "completed"],
      ["Payslips sent", "2027-01-30", "pending"],
    ]);
    expect((await track.listPayRuns()).map(({ id }) => id)).toContain(payRunId);
  });

  it("takes a dropped Milestone off the live list, keeping its History readable", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const approved = (await track.readPayRun(payRunId))!.milestones[1]!;
    await track.moveMilestone(payRunId, approved.id, {
      state: "blocked",
      reason: "Waiting on the client",
    });

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, {
          milestones: [milestones[0]!, { ...milestones[2]!, position: 1 }],
        }),
      ),
    );

    expect(await milestonesOf(payRunId)).toEqual([
      ["Inputs due", "2027-01-18", "pending"],
      ["Pay date", "2027-01-29", "pending"],
    ]);
    const { changes } = (await track.readPayRunHistory(payRunId))!;
    expect(
      changes
        .filter(({ recordId }) => recordId === approved.id)
        .map(({ kind, subject }) => [kind, subject]),
    ).toEqual([
      ["removed", "Payroll approved"],
      ["edited", "Payroll approved"],
      ["added", "Payroll approved"],
    ]);
  });

  it("records the supersession in History by System, reasoned by its Schedule version", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const [inputs, approved, payDate] = (await track.readPayRun(payRunId))!
      .milestones;

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, {
          payDate: "2027-01-28",
          milestones: [
            // Moved a day.
            { ...milestones[0]!, plannedDate: "2027-01-17" },
            // As it was: no Change.
            { ...milestones[2]!, position: 1 },
            {
              position: 2,
              name: "Payslips sent",
              side: "after",
              plannedDate: "2027-01-30",
              role: null,
              parties: [],
            },
          ],
        }),
      ),
    );

    const { changes } = (await track.readPayRunHistory(payRunId))!;
    const supersession = changes.filter(
      ({ reason }) => reason === "Schedule version 2",
    );
    expect(supersession.every(({ by }) => by.name === "System")).toBe(true);
    expect(
      supersession.map(({ record, recordId, kind, before, after }) => ({
        record,
        recordId,
        kind,
        before,
        after,
      })),
    ).toEqual(
      expect.arrayContaining([
        {
          record: "pay-run",
          recordId: payRunId,
          kind: "edited",
          before: { scheduleNumber: 1, payDate: "2027-01-29" },
          after: { scheduleNumber: 2, payDate: "2027-01-28" },
        },
        {
          record: "pay-run-milestone",
          recordId: inputs!.id,
          kind: "edited",
          before: { plannedDate: "2027-01-18" },
          after: { plannedDate: "2027-01-17" },
        },
        expect.objectContaining({
          record: "pay-run-milestone",
          kind: "added",
          after: expect.objectContaining({ name: "Payslips sent" }),
        }),
        {
          record: "pay-run-milestone",
          recordId: approved!.id,
          kind: "removed",
          before: { removed: false },
          after: { removed: true },
        },
      ]),
    );
    expect(supersession).toHaveLength(4);
    expect(supersession.some(({ recordId }) => recordId === payDate!.id)).toBe(
      false,
    );
  });

  it("keeps the version it superseded as a snapshot of its plan and progress then, and the Pay run's Notes", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const [inputs, approved] = (await track.readPayRun(payRunId))!.milestones;
    await track.moveMilestone(payRunId, inputs!.id, { state: "completed" });
    await track.moveMilestone(payRunId, approved!.id, {
      state: "blocked",
      reason: "Waiting on the client",
    });
    await track.addPayRunNote(payRunId, { text: "Client is late again" });

    await receive(
      db,
      scheduleEvent(
        laterVersion(schedule, 2, { milestones: moved(milestones, 1) }),
      ),
    );
    // Later progress leaves the snapshot as it was.
    await track.moveMilestone(payRunId, approved!.id, { state: "completed" });

    expect(await track.listPayRunVersions(payRunId)).toEqual([
      expect.objectContaining({ number: 1, payDate: "2027-01-29" }),
    ]);
    const version = await track.readPayRunVersion(payRunId, 1);
    expect(version).toMatchObject({
      number: 1,
      plannedOnly: false,
      payDate: "2027-01-29",
      periodFirstDay: "2027-01-01",
      periodLastDay: "2027-01-31",
    });
    expect(version!.milestones).toEqual([
      expect.objectContaining({
        name: "Inputs due",
        plannedDate: "2027-01-18",
        state: "completed",
        completedAt: expect.any(String),
        completedBy: expect.objectContaining({ name: "A User" }),
      }),
      expect.objectContaining({
        name: "Payroll approved",
        plannedDate: "2027-01-25",
        state: "blocked",
        reason: "Waiting on the client",
      }),
      expect.objectContaining({ name: "Pay date", state: "pending" }),
    ]);
    expect((await track.listPayRunNotes(payRunId))?.notes).toEqual([
      expect.objectContaining({ text: "Client is late again" }),
    ]);
  });

  it("lists every snapshot newest first, as each later version supersedes the last", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const second = laterVersion(schedule, 2, { payDate: "2027-01-28" });
    await receive(db, scheduleEvent(second));
    await receive(db, scheduleEvent(laterVersion(second, 3)));

    expect(await track.readPayRun(payRunId)).toMatchObject({
      scheduleNumber: 3,
      superseded: true,
    });
    expect(
      (await track.listPayRunVersions(payRunId))!.map(({ number }) => number),
    ).toEqual([2, 1]);
  });
});

describe("a supersession's Changes", () => {
  it("say nothing of Parties, nor do Track's Events, and none is a Milestone's when only its Parties differ", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const publisher = memoryPublisher<TrackEvent>();
    const later = (number: number, days: number) =>
      receive(
        db,
        scheduleEvent(
          laterVersion(schedule, number, {
            milestones: moved(milestones, days).map((milestone) => ({
              ...milestone,
              parties: ["operationsTeam", "auditor"],
            })),
          }),
        ),
      );
    const milestoneChanges = async (reason: string) =>
      (await track.readPayRunHistory(payRunId))!.changes.filter(
        (change) =>
          change.record === "pay-run-milestone" && change.reason === reason,
      );

    await later(2, 0);
    // Every kind the Event names is kept, even one Track doesn't know.
    expect(
      await db
        .selectFrom("payRunMilestones")
        .select(["version", "parties"])
        .where("payRunId", "=", payRunId)
        .execute(),
    ).toEqual(
      milestones.map(() => ({
        version: 1,
        parties: ["operationsTeam", "auditor"],
      })),
    );
    expect(await milestoneChanges("Schedule version 2")).toEqual([]);

    await later(3, 1);
    expect(
      (await milestoneChanges("Schedule version 3")).map(({ after }) =>
        Object.keys(after!),
      ),
    ).toEqual(milestones.map(() => ["plannedDate"]));

    await drainOutbox(db, publisher);
    const ours = publisher.published.filter(
      ({ detail }) => detail.payRunId === payRunId,
    );
    expect(ours).toHaveLength(3);
    expect(JSON.stringify(ours)).not.toMatch(/parties|auditor/);
  });

  it("each say which version they superseded, past a version that came late", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const second = laterVersion(schedule, 2, {
      milestones: moved(milestones, 1),
    });
    const fourth = laterVersion(second, 4, {
      milestones: moved(milestones, 2),
    });
    await receive(db, scheduleEvent(second));
    await receive(db, scheduleEvent(fourth));
    await receive(db, scheduleEvent(laterVersion(second, 3)));

    const { changes } = (await track.readPayRunHistory(payRunId))!;
    expect(
      changes
        .filter(({ reason }) => reason !== undefined)
        .map(({ reason, superseded }) => [reason, superseded]),
    ).toEqual([
      ...Array(4).fill(["Schedule version 4", 2]),
      ...Array(4).fill(["Schedule version 2", 1]),
    ]);
  });
});

describe("a lower Schedule version, arriving late", () => {
  it("leaves the live Pay run untouched and keeps a snapshot of its plan alone, once", async () => {
    const payGroupId = testId("P");
    const first = scheduleRecord({ payGroupId });
    const { payRunId } = await firstVersion({
      ...first,
      id: testId("S"),
      number: 2,
      supersededScheduleId: first.id,
    });
    const inputs = (await track.readPayRun(payRunId))!.milestones[0]!;
    await track.moveMilestone(payRunId, inputs.id, { state: "completed" });
    const before = await track.readPayRun(payRunId);
    const history = await track.readPayRunHistory(payRunId);

    const late = scheduleRecord({
      ...first,
      milestones: moved(milestones, -7),
    });
    await receive(db, scheduleEvent(late));
    await receive(db, scheduleEvent(late, "Schedule announced"));

    // Its snapshot alone shows the Versions tab.
    expect(await track.readPayRun(payRunId)).toEqual({
      ...before,
      superseded: true,
    });
    expect(await track.readPayRunHistory(payRunId)).toEqual(history);
    expect(await track.listPayRunVersions(payRunId)).toEqual([
      expect.objectContaining({ number: 1, plannedOnly: true }),
    ]);
    const version = await track.readPayRunVersion(payRunId, 1);
    expect(
      version!.milestones.map(({ name, plannedDate, state }) => [
        name,
        plannedDate,
        state,
      ]),
    ).toEqual([
      ["Inputs due", "2027-01-11", null],
      ["Payroll approved", "2027-01-18", null],
      ["Pay date", "2027-01-22", null],
    ]);
  });
});

describe("the same Schedule version again", () => {
  it("changes nothing", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    const before = await track.readPayRun(payRunId);

    // A different Schedule of the same key and number changes nothing either.
    await receive(db, scheduleEvent({ ...schedule, id: testId("S") }));
    await receive(db, scheduleEvent(schedule, "Schedule announced"));

    expect(await track.readPayRun(payRunId)).toEqual(before);
    expect(await track.listPayRunVersions(payRunId)).toEqual([]);
  });

  it("fills in the Parties its live Milestones lack, by position, and touches nothing else", async () => {
    const { schedule: first, payRunId } = await firstVersion({
      payGroupId: testId("P"),
    });
    // Version 2 drops "Payroll approved", whose position the Pay date takes.
    const schedule = laterVersion(first, 2, {
      milestones: [
        { ...milestones[0]!, parties: ["account", "auditor"] },
        { ...milestones[2]!, position: 1, parties: ["legalEntity"] },
      ],
    });
    await receive(db, scheduleEvent(schedule));
    const [inputs, payDate] = (await track.readPayRun(payRunId))!.milestones;
    await track.moveMilestone(payRunId, inputs!.id, { state: "completed" });
    await track.moveMilestone(payRunId, payDate!.id, {
      state: "blocked",
      reason: "Bank file rejected",
    });
    await withoutParties(payRunId);
    const before = await stored(payRunId);

    // A different Schedule of the same key and number fills in nothing.
    await receive(db, scheduleEvent({ ...schedule, id: testId("S") }));
    expect(await stored(payRunId)).toEqual(before);

    // In any order: a Milestone's position says which it is.
    const again = {
      ...schedule,
      milestones: [...schedule.milestones].reverse(),
    };
    await receive(db, scheduleEvent(again, "Schedule announced"));

    const parties: Record<string, string[]> = {
      [inputs!.id]: ["account", "auditor"],
      [payDate!.id]: ["legalEntity"],
    };
    expect(await stored(payRunId)).toEqual({
      ...before,
      milestones: before.milestones.map((milestone) => ({
        ...milestone,
        parties: parties[milestone.id] ?? null,
      })),
    });
  });

  it("never overwrites Parties already held, an empty list included, however often it comes", async () => {
    const { schedule, payRunId } = await firstVersion({
      payGroupId: testId("P"),
      milestones: milestones.map((milestone, index) => ({
        ...milestone,
        parties: index === 0 ? [] : ["account"],
      })),
    });
    await withoutParties(payRunId, "Pay date");
    const announced = (kind: string) =>
      receive(
        db,
        scheduleEvent(
          {
            ...schedule,
            milestones: milestones.map((milestone) => ({
              ...milestone,
              parties: [kind],
            })),
          },
          "Schedule announced",
        ),
      );
    const held = async () =>
      (await stored(payRunId)).milestones.map(({ parties }) => parties);

    await announced("legalEntity");
    expect(await held()).toEqual([[], ["account"], ["legalEntity"]]);
    const filled = await stored(payRunId);

    await announced("operationsTeam");
    expect(await stored(payRunId)).toEqual(filled);
  });
});

describe("a Pay run first made from a backfilled version 2", () => {
  it("holds that version, with no snapshot and no Versions", async () => {
    const payGroupId = testId("P");
    const { payRunId } = await firstVersion({
      payGroupId,
      number: 2,
      supersededScheduleId: testId("S"),
    });

    expect(await track.readPayRun(payRunId)).toMatchObject({
      scheduleNumber: 2,
      superseded: false,
    });
    expect(await track.listPayRunVersions(payRunId)).toEqual([]);
  });
});

describe("a Supplementary cycle's and an Off-cycle's later versions", () => {
  it("supersede their own Pay run by their own schedule key", async () => {
    const payGroupId = testId("P");
    const supplementary = await firstVersion({
      payGroupId,
      supplementaryCycleId: testId("SC"),
    });
    const offCycle = scheduleRecord({
      payGroupId,
      offCycleId: testId("OC"),
      periodFirstDay: null,
      periodLastDay: null,
    });
    await receive(db, scheduleEvent(offCycle));
    const regular = scheduleRecord({ payGroupId });
    await receive(db, scheduleEvent(regular));

    await receive(
      db,
      scheduleEvent(
        laterVersion(supplementary.schedule, 2, { payDate: "2027-01-20" }),
      ),
    );
    await receive(
      db,
      scheduleEvent(laterVersion(offCycle, 2, { payDate: "2027-02-12" })),
    );

    const payRuns = (await track.listPayRuns()).filter(
      ({ payGroup }) => payGroup.id === payGroupId,
    );
    expect(
      payRuns.map(({ cycleKind, payDate }) => [cycleKind, payDate]).sort(),
    ).toEqual([
      ["off-cycle", "2027-02-12"],
      ["regular", "2027-01-29"],
      ["supplementary", "2027-01-20"],
    ]);
    expect(await track.readPayRun(supplementary.payRunId)).toMatchObject({
      scheduleNumber: 2,
    });
  });
});
