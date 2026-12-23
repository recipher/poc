// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { receive } from "./receive.server.ts";

// Which Pay run holds a Schedule, by the Schedule's id, as Entities links
// a Live Schedule to its Pay run without knowing Track's own id for it.

const db = await testDb<DB>();
const administrator = trackDataOf(db);

/** A Schedule Track has received, made Live: its id. */
async function received() {
  const schedule = scheduleRecord({ payGroupId: testId("P") });
  await receive(db, scheduleEvent(schedule));
  return schedule.id;
}

describe("A Schedule's Pay run", () => {
  it("is the Pay run Track made for the Schedule", async () => {
    const scheduleId = await received();

    const id = await administrator.findScheduledPayRun(scheduleId);
    expect(id).toBeDefined();
    expect((await administrator.readPayRun(id!))?.scheduleId).toBe(
      scheduleId,
    );
  });

  it("is none for a Schedule Track hasn't received", async () => {
    expect(
      await administrator.findScheduledPayRun(testId("S")),
    ).toBeUndefined();
  });

  it("is none for a User who may not see it", async () => {
    const scheduleId = await received();
    const owner = trackDataOf(db, {
      grants: { "account:01KH0000000000000000000AC1": ["owner"] },
    });

    expect(await owner.findScheduledPayRun(scheduleId)).toBeUndefined();
  });

  it("fails closed when FGA doesn't answer", async () => {
    const scheduleId = await received();
    const unanswered = trackDataOf(db, { unavailable: true });

    await expect(unanswered.findScheduledPayRun(scheduleId)).rejects.toThrow(
      FgaUnavailable,
    );
  });
});
