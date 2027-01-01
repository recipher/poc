// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  offCycleEvent,
  offCycleRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  supplementaryCycleEvent,
  supplementaryCycleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// Pay runs whose parent records Entities or Account Archive: an Archived
// Off-cycle Cancels its Pay run, unless Completed, and locks its
// Milestones; any other Archived parent only badges it.

const db = await testDb<DB>();
const track = trackDataOf(db);

afterEach(() => {
  vi.useRealTimers();
});

/** A Pay run's id, found by its Schedule's id, in either view. */
async function payRunIdOf(scheduleId: string) {
  for (const view of ["active", "historical"] as const) {
    for (const { id } of await track.listPayRuns({ view })) {
      const payRun = await track.readPayRun(id);
      if (payRun?.scheduleId === scheduleId) return id;
    }
  }
  throw new Error("Not received");
}

/** Every parent of one Pay run, received, and the Pay run: what it's under. */
async function received({
  kind,
}: {
  kind: "regular" | "supplementary" | "off-cycle";
}) {
  const account = accountRecord();
  const legalEntity = legalEntityRecord({ accountId: account.id });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id });
  const supplementaryCycle = supplementaryCycleRecord({
    payGroupId: payGroup.id,
  });
  const offCycle = offCycleRecord({ payGroupId: payGroup.id });
  await receive(db, accountEvent("Account added", account));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(
    db,
    supplementaryCycleEvent("Supplementary cycle added", supplementaryCycle),
  );
  await receive(db, offCycleEvent("Off-cycle added", offCycle));
  const schedule = scheduleRecord({
    payGroupId: payGroup.id,
    ...(kind === "supplementary" && {
      supplementaryCycleId: supplementaryCycle.id,
    }),
    ...(kind === "off-cycle" && {
      offCycleId: offCycle.id,
      periodFirstDay: null,
      periodLastDay: null,
    }),
  });
  await receive(db, scheduleEvent(schedule));
  const id = await payRunIdOf(schedule.id);
  return { id, account, legalEntity, payGroup, supplementaryCycle, offCycle };
}

/** Archives the Off-cycle `offCycle`, at its next version. */
async function archiveOffCycle(offCycle: ReturnType<typeof offCycleRecord>) {
  const archived = {
    ...offCycle,
    archived: true,
    version: offCycle.version + 1,
  };
  await receive(db, offCycleEvent("Off-cycle archived", archived));
  return archived;
}

describe("an Off-cycle Archived in Entities", () => {
  it("Cancels its Pay run, which moves to historical", async () => {
    const { id, offCycle } = await received({ kind: "off-cycle" });

    await archiveOffCycle(offCycle);

    expect(await track.readPayRun(id)).toMatchObject({
      status: "cancelled",
      archived: true,
      locked: true,
    });
    const active = await track.listPayRuns({ view: "active" });
    expect(active.map((listed) => listed.id)).not.toContain(id);
    const historical = await track.listPayRuns({ view: "historical" });
    expect(historical.find((listed) => listed.id === id)).toMatchObject({
      status: "cancelled",
    });
  });

  it("is never Overdue, nor are its Milestones", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-15T12:00:00Z"));
    const { id, offCycle } = await received({ kind: "off-cycle" });
    expect(await track.readPayRun(id)).toMatchObject({ overdue: true });

    await archiveOffCycle(offCycle);

    const payRun = (await track.readPayRun(id))!;
    expect(payRun.overdue).toBe(false);
    expect(payRun.milestones.map(({ overdue }) => overdue)).toEqual([
      false,
      false,
      false,
    ]);
    const historical = await track.listPayRuns({ view: "historical" });
    expect(historical.find((listed) => listed.id === id)).toMatchObject({
      overdue: false,
    });
  });

  it("refuses every Milestone move, a reason's edit included, changing nothing", async () => {
    const { id, offCycle } = await received({ kind: "off-cycle" });
    const [inputs, approved] = (await track.readPayRun(id))!.milestones;
    await track.moveMilestone(id, approved!.id, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    const { changes } = (await track.readPayRunHistory(id))!;

    await archiveOffCycle(offCycle);

    for (const move of [
      { state: "in-progress" },
      { state: "completed" },
      { state: "skipped", reason: "Called off" },
    ] as const) {
      expect(await track.moveMilestone(id, inputs!.id, move)).toEqual({
        ok: false,
        failure: "offCycleArchived",
      });
    }
    expect(
      await track.moveMilestone(id, approved!.id, {
        state: "blocked",
        reason: "Still waiting",
      }),
    ).toEqual({ ok: false, failure: "offCycleArchived" });
    const payRun = (await track.readPayRun(id))!;
    expect(
      payRun.milestones.map(({ state, reason }) => [state, reason]),
    ).toEqual([
      ["pending", null],
      ["blocked", "Waiting on the bank"],
      ["pending", null],
    ]);
    expect((await track.readPayRunHistory(id))!.changes).toEqual(changes);
  });

  it("still takes Notes", async () => {
    const { id, offCycle } = await received({ kind: "off-cycle" });
    await archiveOffCycle(offCycle);

    expect(
      await track.addPayRunNote(id, { text: "Called off by the client." }),
    ).toMatchObject({ ok: true });
    expect((await track.listPayRunNotes(id))?.notes).toMatchObject([
      { text: "Called off by the client." },
    ]);
  });

  it("resumes its Pay run, Milestones as they were, once Restored, writing no Change either way", async () => {
    const { id, offCycle } = await received({ kind: "off-cycle" });
    const [inputs, approved] = (await track.readPayRun(id))!.milestones;
    await track.moveMilestone(id, inputs!.id, { state: "completed" });
    await track.moveMilestone(id, approved!.id, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    const before = (await track.readPayRunHistory(id))!;

    const archived = await archiveOffCycle(offCycle);
    await receive(
      db,
      offCycleEvent("Off-cycle restored", {
        ...archived,
        archived: false,
        version: archived.version + 1,
      }),
    );

    const payRun = (await track.readPayRun(id))!;
    expect(payRun).toMatchObject({
      status: "blocked",
      archived: false,
      locked: false,
    });
    expect(
      payRun.milestones.map(({ state, reason }) => [state, reason]),
    ).toEqual([
      ["completed", null],
      ["blocked", "Waiting on the bank"],
      ["pending", null],
    ]);
    expect(
      (await track.listPayRuns({ view: "active" })).map((listed) => listed.id),
    ).toContain(id);
    expect((await track.readPayRunHistory(id))!.changes).toEqual(
      before.changes,
    );
    expect(
      await track.moveMilestone(id, inputs!.id, { state: "in-progress" }),
    ).toEqual({ ok: true });
  });

  it("leaves an already-Completed Pay run Completed, badged Archived, its Milestones locked", async () => {
    const { id, offCycle } = await received({ kind: "off-cycle" });
    for (const { id: milestoneId } of (await track.readPayRun(id))!
      .milestones) {
      await track.moveMilestone(id, milestoneId, { state: "completed" });
    }

    await archiveOffCycle(offCycle);

    expect(await track.readPayRun(id)).toMatchObject({
      status: "completed",
      archived: true,
      locked: true,
    });
    const [first] = (await track.readPayRun(id))!.milestones;
    expect(
      await track.moveMilestone(id, first!.id, { state: "pending" }),
    ).toEqual({ ok: false, failure: "offCycleArchived" });
  });

  it("takes a late, older Event as changing nothing", async () => {
    const { id, offCycle } = await received({ kind: "off-cycle" });
    await archiveOffCycle(offCycle);

    await receive(db, offCycleEvent("Off-cycle announced", offCycle));

    expect(await track.readPayRun(id)).toMatchObject({ status: "cancelled" });
  });
});

describe("any other parent Archived", () => {
  const parents = {
    Account: async ({ account }: Awaited<ReturnType<typeof received>>) =>
      receive(
        db,
        accountEvent("Account archived", {
          ...account,
          archived: true,
          version: 2,
        }),
      ),
    "Legal Entity": async ({
      legalEntity,
    }: Awaited<ReturnType<typeof received>>) =>
      receive(
        db,
        legalEntityEvent("Legal Entity archived", {
          ...legalEntity,
          archived: true,
          version: 2,
        }),
      ),
    "Pay group": async ({ payGroup }: Awaited<ReturnType<typeof received>>) =>
      receive(
        db,
        payGroupEvent("Pay group archived", {
          ...payGroup,
          archived: true,
          version: 2,
        }),
      ),
    "Supplementary cycle": async ({
      supplementaryCycle,
    }: Awaited<ReturnType<typeof received>>) =>
      receive(
        db,
        supplementaryCycleEvent("Supplementary cycle archived", {
          ...supplementaryCycle,
          archived: true,
          version: 2,
        }),
      ),
  };

  for (const [parent, archive] of Object.entries(parents)) {
    it(`keeps a Pay run under an Archived ${parent} active and updatable, badged Archived`, async () => {
      const parts = await received({ kind: "supplementary" });
      const { id } = parts;

      await archive(parts);

      expect(await track.readPayRun(id)).toMatchObject({
        status: "not-started",
        archived: true,
        locked: false,
      });
      expect(
        (await track.listPayRuns({ view: "active" })).find(
          (listed) => listed.id === id,
        ),
      ).toMatchObject({ archived: true });
      const [inputs, approved] = (await track.readPayRun(id))!.milestones;
      expect(
        await track.moveMilestone(id, inputs!.id, { state: "completed" }),
      ).toEqual({ ok: true });
      expect(
        await track.moveMilestone(id, approved!.id, {
          state: "skipped",
          reason: "Not this time",
        }),
      ).toEqual({ ok: true });
      expect(await track.readPayRun(id)).toMatchObject({
        status: "in-progress",
      });
    });
  }

  it("changes only the badge once the parent is Restored", async () => {
    const { id, payGroup } = await received({ kind: "regular" });
    const [inputs] = (await track.readPayRun(id))!.milestones;
    await track.moveMilestone(id, inputs!.id, { state: "in-progress" });
    const before = (await track.readPayRun(id))!;
    const { changes } = (await track.readPayRunHistory(id))!;

    await receive(
      db,
      payGroupEvent("Pay group archived", {
        ...payGroup,
        archived: true,
        version: 2,
      }),
    );
    await receive(
      db,
      payGroupEvent("Pay group restored", { ...payGroup, version: 3 }),
    );

    expect(await track.readPayRun(id)).toEqual(before);
    expect(before.archived).toBe(false);
    expect((await track.readPayRunHistory(id))!.changes).toEqual(changes);
  });

  it("keeps a Pay run whose cycle Copy is missing unbadged and unlocked", async () => {
    const schedule = scheduleRecord({
      payGroupId: testId("P"),
      offCycleId: testId("R"),
      periodFirstDay: null,
      periodLastDay: null,
    });
    await receive(db, scheduleEvent(schedule));
    const id = await payRunIdOf(schedule.id);

    expect(await track.readPayRun(id)).toMatchObject({
      status: "not-started",
      archived: false,
      locked: false,
    });
  });
});
