// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { receive } from "./receive.server.ts";

// What Track's data gives each User of its Pay runs: an Administrator
// every one, by Pay date; anyone else, an Account Owner or Payroll manager,
// none.

const db = await testDb<DB>();
const administrator = trackDataOf(db);

/** A Pay run received from a Live Schedule paid on `payDate`: its id. */
async function payRunPaidOn(payDate: string) {
  const schedule = scheduleRecord({
    payGroupId: testId("P"),
    payDate,
  });
  await receive(db, scheduleEvent(schedule));
  const listed = await administrator.listPayRuns();
  for (const { id } of listed) {
    if ((await administrator.readPayRun(id))?.scheduleId === schedule.id) {
      return id;
    }
  }
  throw new Error("Not received");
}

/** An Account Owner's grants on their Account. */
const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

describe("Pay runs", () => {
  it("lists every Pay run to an Administrator, by Pay date", async () => {
    const later = await payRunPaidOn("2027-03-31");
    const sooner = await payRunPaidOn("2027-02-26");

    const ids = (await administrator.listPayRuns()).map(({ id }) => id);
    expect(ids.indexOf(sooner)).toBeLessThan(ids.indexOf(later));
  });

  it("lists none to anyone but an Administrator, and opens none", async () => {
    const id = await payRunPaidOn("2027-04-30");
    const owner = trackDataOf(db, { grants: ownerGrants });

    expect(await owner.listPayRuns()).toEqual([]);
    expect(await owner.readPayRun(id)).toBeUndefined();
    expect(await owner.readPayRunHistory(id)).toBeUndefined();
  });

  it("opens no Pay run Track doesn't hold", async () => {
    expect(await administrator.readPayRun(testId("R"))).toBeUndefined();
  });

  it("fails closed when FGA doesn't answer", async () => {
    const id = await payRunPaidOn("2027-05-28");
    const unanswered = trackDataOf(db, { unavailable: true });

    await expect(unanswered.listPayRuns()).rejects.toThrow(FgaUnavailable);
    await expect(unanswered.readPayRun(id)).rejects.toThrow(FgaUnavailable);
  });
});
