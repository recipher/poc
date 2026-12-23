// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { testUser, trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { receive } from "./receive.server.ts";

// An Administrator edits a Blocked or Skipped Milestone's reason without
// moving it out of its Milestone state.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** A Pay run received from a Live Schedule, its first Milestone Blocked. */
async function blockedReceived() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  const listed = await track.listPayRuns();
  for (const { id } of listed) {
    const payRun = (await track.readPayRun(id))!;
    if (payRun.scheduleId !== schedule.id) continue;
    const inputs = payRun.milestones[0]!;
    await track.moveMilestone(id, inputs.id, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    return { id, milestoneId: inputs.id };
  }
  throw new Error("Not received");
}

describe("editing a reason", () => {
  for (const state of ["blocked", "skipped"] as const) {
    it(`edits a ${state} Milestone's reason alone, as an edited Change of its reason`, async () => {
      const { id, milestoneId } = await blockedReceived();
      if (state === "skipped") {
        await track.moveMilestone(id, milestoneId, {
          state,
          reason: "Waiting on the bank",
        });
      }

      expect(
        await track.moveMilestone(id, milestoneId, {
          state,
          reason: "  The bank replied: Friday  ",
        }),
      ).toEqual({ ok: true });

      const payRun = (await track.readPayRun(id))!;
      expect(payRun.milestones[0]).toMatchObject({
        state,
        reason: "The bank replied: Friday",
      });
      const [latest] = (await track.readPayRunHistory(id))!.changes;
      expect(latest).toMatchObject({
        kind: "edited",
        recordId: milestoneId,
        by: testUser,
      });
      // Only the reason moved, so only the reason is in the Change.
      expect(latest!.before).toEqual({ reason: "Waiting on the bank" });
      expect(latest!.after).toEqual({ reason: "The bank replied: Friday" });
    });
  }

  it("writes no Change when the reason is the same", async () => {
    const { id, milestoneId } = await blockedReceived();
    const { changes } = (await track.readPayRunHistory(id))!;

    expect(
      await track.moveMilestone(id, milestoneId, {
        state: "blocked",
        reason: "Waiting on the bank ",
      }),
    ).toEqual({ ok: true });

    expect((await track.readPayRunHistory(id))!.changes).toEqual(changes);
  });

  it("refuses a blank reason, keeping the one held", async () => {
    const { id, milestoneId } = await blockedReceived();

    expect(
      await track.moveMilestone(id, milestoneId, {
        state: "blocked",
        reason: "   ",
      }),
    ).toEqual({ ok: false, failure: "reasonRequired" });

    expect((await track.readPayRun(id))!.milestones[0]).toMatchObject({
      reason: "Waiting on the bank",
    });
  });
});
