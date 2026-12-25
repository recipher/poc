// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable, platform } from "@poc/fga";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { testUser, trackDataOf } from "../test/data.ts";
import {
  milestones,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// An Administrator moves a Pay run's Milestones through their Milestone
// states, read back through Track's data with their History.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** A Pay run received from a Live Schedule, as its page reads it. */
async function payRunReceived(
  changes: Partial<Parameters<typeof scheduleRecord>[0]> = {},
) {
  const schedule = scheduleRecord({ payGroupId: testId("P"), ...changes });
  await receive(db, scheduleEvent(schedule));
  for (const { id } of await track.listPayRuns({ view: "active" })) {
    const payRun = await track.readPayRun(id);
    if (payRun?.scheduleId === schedule.id) return payRun;
  }
  throw new Error("Not received");
}

/** The Pay run `id`'s Milestone `name`, as its page reads it. */
async function milestoneOf(id: string, name: string) {
  const payRun = await track.readPayRun(id);
  return payRun!.milestones.find((milestone) => milestone.name === name)!;
}

/** The Pay run `id`'s History, newest first, kind and subject. */
async function changesOf(id: string) {
  const { changes } = (await track.readPayRunHistory(id))!;
  return changes;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("moving a Milestone", () => {
  it("moves it to In progress at once, writing an edited Change on it", async () => {
    const payRun = await payRunReceived();
    const inputs = payRun.milestones[0]!;

    expect(
      await track.moveMilestone(payRun.id, inputs.id, { state: "in-progress" }),
    ).toEqual({ ok: true });

    expect(await milestoneOf(payRun.id, "Inputs due")).toMatchObject({
      state: "in-progress",
      reason: null,
      completedAt: null,
      completedBy: null,
    });
    const [latest] = await changesOf(payRun.id);
    expect(latest).toMatchObject({
      kind: "edited",
      record: "pay-run-milestone",
      recordId: inputs.id,
      subject: "Inputs due",
      by: testUser,
      before: { state: "pending" },
      after: { state: "in-progress" },
    });
  });

  it("refuses Blocked or Skipped without a reason, changing nothing", async () => {
    const payRun = await payRunReceived();
    const inputs = payRun.milestones[0]!;

    for (const state of ["blocked", "skipped"] as const) {
      expect(
        await track.moveMilestone(payRun.id, inputs.id, { state }),
      ).toEqual({ ok: false, failure: "reasonRequired" });
      expect(
        await track.moveMilestone(payRun.id, inputs.id, {
          state,
          reason: "   ",
        }),
      ).toEqual({ ok: false, failure: "reasonRequired" });
    }

    expect((await milestoneOf(payRun.id, "Inputs due")).state).toBe("pending");
    expect(await changesOf(payRun.id)).toHaveLength(4);
  });

  it("refuses a reason longer than 200 characters", async () => {
    const payRun = await payRunReceived();

    expect(
      await track.moveMilestone(payRun.id, payRun.milestones[0]!.id, {
        state: "blocked",
        reason: "x".repeat(201),
      }),
    ).toEqual({ ok: false, failure: "reasonTooLong" });
  });

  it("keeps a Blocked or Skipped reason, trimmed, and clears it on leaving", async () => {
    const payRun = await payRunReceived();
    const inputs = payRun.milestones[0]!;

    await track.moveMilestone(payRun.id, inputs.id, {
      state: "blocked",
      reason: "  Waiting on the client ",
    });
    expect(await milestoneOf(payRun.id, "Inputs due")).toMatchObject({
      state: "blocked",
      reason: "Waiting on the client",
    });

    await track.moveMilestone(payRun.id, inputs.id, {
      state: "skipped",
      reason: "Not needed this month",
    });
    expect(await milestoneOf(payRun.id, "Inputs due")).toMatchObject({
      state: "skipped",
      reason: "Not needed this month",
    });

    await track.moveMilestone(payRun.id, inputs.id, {
      state: "pending",
      reason: "ignored",
    });
    expect(await milestoneOf(payRun.id, "Inputs due")).toMatchObject({
      state: "pending",
      reason: null,
    });
    const [reopened, skipped] = await changesOf(payRun.id);
    expect(skipped).toMatchObject({
      before: { state: "blocked", reason: "Waiting on the client" },
      after: { state: "skipped", reason: "Not needed this month" },
    });
    expect(reopened).toMatchObject({
      before: { state: "skipped", reason: "Not needed this month" },
      after: { state: "pending", reason: null },
    });
  });

  it("stamps Completed with the time and Author, and reopening clears them while History keeps them", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-19T10:30:00.000Z"));
    const payRun = await payRunReceived();
    const inputs = payRun.milestones[0]!;

    await track.moveMilestone(payRun.id, inputs.id, { state: "completed" });
    const completed = await milestoneOf(payRun.id, "Inputs due");
    expect(completed).toMatchObject({
      state: "completed",
      completedBy: testUser,
    });
    expect(completed.completedAt).not.toBeNull();

    await track.moveMilestone(payRun.id, inputs.id, { state: "in-progress" });
    expect(await milestoneOf(payRun.id, "Inputs due")).toMatchObject({
      state: "in-progress",
      completedAt: null,
      completedBy: null,
    });
    const [reopened] = await changesOf(payRun.id);
    expect(reopened).toMatchObject({
      before: { state: "completed", completedAt: completed.completedAt },
      after: { state: "in-progress", completedAt: null },
    });
  });

  it("moves in any order, any state to any other", async () => {
    const payRun = await payRunReceived();
    const [, approved, payDate] = payRun.milestones;

    await track.moveMilestone(payRun.id, payDate!.id, { state: "completed" });
    await track.moveMilestone(payRun.id, approved!.id, {
      state: "skipped",
      reason: "Auto-approved",
    });
    await track.moveMilestone(payRun.id, payDate!.id, {
      state: "blocked",
      reason: "Bank holiday",
    });
    await track.moveMilestone(payRun.id, approved!.id, { state: "completed" });

    const read = await track.readPayRun(payRun.id);
    expect(read!.milestones.map(({ state }) => state)).toEqual([
      "pending",
      "completed",
      "blocked",
    ]);
  });

  it("writes no Change for a move to the state it's in", async () => {
    const payRun = await payRunReceived();
    const inputs = payRun.milestones[0]!;
    await track.moveMilestone(payRun.id, inputs.id, { state: "completed" });
    const before = await milestoneOf(payRun.id, "Inputs due");

    expect(
      await track.moveMilestone(payRun.id, inputs.id, { state: "completed" }),
    ).toEqual({ ok: true });

    expect(await milestoneOf(payRun.id, "Inputs due")).toEqual(before);
    expect(await changesOf(payRun.id)).toHaveLength(5);
  });

  it("refuses a Milestone not of the Pay run, or a Pay run Track doesn't hold", async () => {
    const payRun = await payRunReceived();
    const other = await payRunReceived();

    expect(
      await track.moveMilestone(payRun.id, other.milestones[0]!.id, {
        state: "completed",
      }),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(
      await track.moveMilestone(testId("R"), testId("MS"), {
        state: "completed",
      }),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("refuses anyone but an Administrator, asked live, and fails closed", async () => {
    const payRun = await payRunReceived();
    const inputs = payRun.milestones[0]!;
    const owner = trackDataOf(db, {
      grants: { "account:01KH0000000000000000000AC1": ["owner"] },
    });
    // FGA's lagging reads still say a former Administrator is one.
    const former = trackDataOf(db, {
      grants: {},
      stale: { [platform]: ["administrator"] },
    });
    const unanswered = trackDataOf(db, { unavailable: true });

    for (const data of [owner, former]) {
      expect(
        await data.moveMilestone(payRun.id, inputs.id, { state: "completed" }),
      ).toEqual({ ok: false, failure: "notPermitted" });
    }
    await expect(
      unanswered.moveMilestone(payRun.id, inputs.id, { state: "completed" }),
    ).rejects.toThrow(FgaUnavailable);
    expect((await milestoneOf(payRun.id, "Inputs due")).state).toBe("pending");
  });
});

/** Moves the Pay run's Milestones to `states`, in order, with a reason where needed. */
async function moveAll(
  payRun: Awaited<ReturnType<typeof payRunReceived>>,
  states: Parameters<typeof track.moveMilestone>[2]["state"][],
) {
  for (const [index, state] of states.entries()) {
    const result = await track.moveMilestone(
      payRun.id,
      payRun.milestones[index]!.id,
      { state, reason: "Because" },
    );
    expect(result).toEqual({ ok: true });
  }
}

/** The Pay run `id` as the `view` list shows it, if it does. */
async function listed(id: string, view: "active" | "historical") {
  return (await track.listPayRuns({ view })).find((payRun) => payRun.id === id);
}

describe("a Pay run's status", () => {
  it.each([
    [["pending", "pending", "pending"], "not-started"],
    [["in-progress", "pending", "pending"], "in-progress"],
    [["completed", "pending", "pending"], "in-progress"],
    [["skipped", "pending", "pending"], "in-progress"],
    [["completed", "blocked", "in-progress"], "blocked"],
    [["blocked", "pending", "pending"], "blocked"],
    [["completed", "skipped", "completed"], "completed"],
  ] as const)("with Milestones %j is %s", async (states, status) => {
    const payRun = await payRunReceived();
    await moveAll(payRun, [...states]);

    expect((await track.readPayRun(payRun.id))!.status).toBe(status);
  });

  it("is historical once every Milestone is Completed or Skipped, even before its Pay date, and active again when one is reopened", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T12:00:00.000Z"));
    const payRun = await payRunReceived();

    await moveAll(payRun, ["completed", "skipped", "in-progress"]);
    expect(await listed(payRun.id, "active")).toBeDefined();
    expect(await listed(payRun.id, "historical")).toBeUndefined();

    await moveAll(payRun, ["completed", "skipped", "completed"]);
    expect(await listed(payRun.id, "active")).toBeUndefined();
    expect(await listed(payRun.id, "historical")).toMatchObject({
      status: "completed",
      nextMilestone: null,
    });

    await track.moveMilestone(payRun.id, payRun.milestones[1]!.id, {
      state: "pending",
    });
    expect(await listed(payRun.id, "historical")).toBeUndefined();
    expect(await listed(payRun.id, "active")).toMatchObject({
      status: "in-progress",
      nextMilestone: { name: "Payroll approved", plannedDate: "2027-01-25" },
    });
  });

  it("lists active ones by Pay date ascending, historical ones descending", async () => {
    const payRuns: Awaited<ReturnType<typeof payRunReceived>>[] = [];
    for (const payDate of ["2027-03-31", "2027-02-26", "2027-04-30"]) {
      payRuns.push(await payRunReceived({ payDate }));
    }
    const [march, february, april] = payRuns;
    const order = (listed: { id: string }[]) =>
      listed
        .map(({ id }) => id)
        .filter((id) => payRuns.some((payRun) => payRun.id === id));

    expect(order(await track.listPayRuns())).toEqual([
      february!.id,
      march!.id,
      april!.id,
    ]);

    for (const payRun of payRuns) {
      await moveAll(payRun, ["completed", "completed", "completed"]);
    }
    expect(order(await track.listPayRuns({ view: "historical" }))).toEqual([
      april!.id,
      march!.id,
      february!.id,
    ]);
  });

  it("names the open Milestone planned first, whatever their order, and of those on a day the first in order", async () => {
    const planned = ["2027-01-28", "2027-01-25", "2027-01-25"];
    const payRun = await payRunReceived({
      milestones: milestones.map((milestone, index) => ({
        ...milestone,
        plannedDate: planned[index]!,
      })),
    });

    expect(await listed(payRun.id, "active")).toMatchObject({
      nextMilestone: { name: "Payroll approved", plannedDate: "2027-01-25" },
    });

    await moveAll(payRun, ["pending", "completed", "completed"]);
    expect(await listed(payRun.id, "active")).toMatchObject({
      nextMilestone: { name: "Inputs due", plannedDate: "2027-01-28" },
    });
  });

  it("names the next open Milestone past those Completed or Skipped", async () => {
    const payRun = await payRunReceived();
    await moveAll(payRun, ["completed", "skipped", "blocked"]);

    expect(await listed(payRun.id, "active")).toMatchObject({
      nextMilestone: { name: "Pay date", plannedDate: "2027-01-29" },
    });
  });
});

describe("Overdue", () => {
  /** Fixes today, as a UTC date, to `date` at `time`. */
  function today(date: string, time = "12:00:00.000Z") {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${date}T${time}`));
  }

  it("flags an open Milestone planned before today's UTC date, and its Pay run", async () => {
    today("2027-01-19");
    const payRun = await payRunReceived();

    const read = await track.readPayRun(payRun.id);
    expect(read!.milestones.map(({ overdue }) => overdue)).toEqual([
      true,
      false,
      false,
    ]);
    expect(read!.overdue).toBe(true);
    expect((await listed(payRun.id, "active"))!.overdue).toBe(true);
  });

  it("doesn't flag one planned today, by the UTC date late in the day", async () => {
    today("2027-01-18", "23:59:59.000Z");
    const payRun = await payRunReceived();

    const read = await track.readPayRun(payRun.id);
    expect(read!.milestones[0]!.overdue).toBe(false);
    expect(read!.overdue).toBe(false);
  });

  it.each(["pending", "in-progress", "blocked"] as const)(
    "flags one %s",
    async (state) => {
      today("2027-01-19");
      const payRun = await payRunReceived();
      await moveAll(payRun, [state]);

      expect((await milestoneOf(payRun.id, "Inputs due")).overdue).toBe(true);
    },
  );

  it.each(["completed", "skipped"] as const)(
    "doesn't flag one %s, nor its Pay run",
    async (state) => {
      today("2027-01-19");
      const payRun = await payRunReceived();
      await moveAll(payRun, [state]);

      const read = await track.readPayRun(payRun.id);
      expect(read!.milestones[0]!.overdue).toBe(false);
      expect(read!.overdue).toBe(false);
    },
  );
});

describe("a Pay run's History", () => {
  it("reads the Pay run's and its Milestones' Changes as one page, newest first, each Milestone's labelled with its name", async () => {
    const payRun = await payRunReceived();
    await moveAll(payRun, ["completed", "blocked"]);

    const changes = await changesOf(payRun.id);
    expect(
      changes.map(({ kind, record, subject }) => [kind, record, subject]),
    ).toEqual([
      ["edited", "pay-run-milestone", "Payroll approved"],
      ["edited", "pay-run-milestone", "Inputs due"],
      // The Pay run and its Milestones were added in one transaction.
      ...changes
        .slice(2)
        .map(({ record, subject }) => ["added", record, subject]),
    ]);
    expect(
      changes
        .slice(2)
        .map(({ subject }) => subject ?? "Pay run")
        .sort(),
    ).toEqual(["Inputs due", "Pay date", "Pay run", "Payroll approved"]);
  });
});
