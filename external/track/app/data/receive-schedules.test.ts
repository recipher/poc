// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// A Live Schedule, approved or announced by Entities, becomes a Pay run,
// read back through Track's data as an Administrator sees it.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** A Legal Entity and its Pay group, received into Track's Copies. */
async function payGroupReceived() {
  const legalEntity = legalEntityRecord({ legalName: "Acme Payroll Ltd" });
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    name: "Monthly",
  });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  return { legalEntity, payGroup };
}

/** The one Pay run of `scheduleId`, as the list shows it. */
async function listedOf(scheduleId: string) {
  const payRuns = await track.listPayRuns();
  const page = await Promise.all(
    payRuns.map(async ({ id }) => track.readPayRun(id)),
  );
  return page.filter((payRun) => payRun?.scheduleId === scheduleId);
}

describe("receiving a Live Schedule", () => {
  it("makes a Regular cycle's Pay run, its Milestones in order and Pending", async () => {
    const { legalEntity, payGroup } = await payGroupReceived();
    const schedule = scheduleRecord({ payGroupId: payGroup.id });

    await receive(db, scheduleEvent(schedule));

    const [payRun] = await listedOf(schedule.id);
    expect(payRun).toMatchObject({
      cycleKind: "regular",
      payGroup: { id: payGroup.id, name: "Monthly" },
      legalEntity: { id: legalEntity.id, name: "Acme Payroll Ltd" },
      periodFirstDay: "2027-01-01",
      periodLastDay: "2027-01-31",
      payDate: "2027-01-29",
      scheduleNumber: 1,
    });
    expect(payRun?.id).not.toBe(schedule.id);
    expect(
      payRun?.milestones.map(({ name, plannedDate, state }) => [
        name,
        plannedDate,
        state,
      ]),
    ).toEqual([
      ["Inputs due", "2027-01-18", "pending"],
      ["Payroll approved", "2027-01-25", "pending"],
      ["Pay date", "2027-01-29", "pending"],
    ]);
  });

  it("makes a Supplementary cycle's Pay run, for its Pay period", async () => {
    const { payGroup } = await payGroupReceived();
    const supplementaryCycleId = testId("SC");
    const regular = scheduleRecord({ payGroupId: payGroup.id });
    const supplementary = scheduleRecord({
      payGroupId: payGroup.id,
      supplementaryCycleId,
      payDate: "2027-01-22",
    });

    await receive(db, scheduleEvent(regular));
    await receive(db, scheduleEvent(supplementary, "Schedule announced"));

    expect(await listedOf(supplementary.id)).toEqual([
      expect.objectContaining({
        cycleKind: "supplementary",
        periodFirstDay: "2027-01-01",
        payDate: "2027-01-22",
      }),
    ]);
    // Beside its Pay group's Regular cycle in the same Pay period.
    expect(await listedOf(regular.id)).toHaveLength(1);
  });

  it("makes an Off-cycle's Pay run, with no Pay period", async () => {
    const { payGroup } = await payGroupReceived();
    const schedule = scheduleRecord({
      payGroupId: payGroup.id,
      offCycleId: testId("OC"),
      periodFirstDay: null,
      periodLastDay: null,
      payDate: "2027-02-10",
    });

    await receive(db, scheduleEvent(schedule, "Schedule announced"));

    expect(await listedOf(schedule.id)).toEqual([
      expect.objectContaining({
        cycleKind: "off-cycle",
        periodFirstDay: null,
        periodLastDay: null,
        payDate: "2027-02-10",
      }),
    ]);
  });

  it("makes one Pay run of a Schedule delivered twice, approved then announced", async () => {
    const { payGroup } = await payGroupReceived();
    const schedule = scheduleRecord({ payGroupId: payGroup.id });

    await receive(db, scheduleEvent(schedule));
    await receive(db, scheduleEvent(schedule));
    await receive(db, scheduleEvent(schedule, "Schedule announced"));

    const payRuns = await listedOf(schedule.id);
    expect(payRuns).toHaveLength(1);
    expect(payRuns[0]?.milestones).toHaveLength(3);
    const { changes } = (await track.readPayRunHistory(payRuns[0]!.id))!;
    expect(changes).toHaveLength(4);
  });

  it("lands a Schedule that arrives before its Pay group and Legal Entity, named once they do", async () => {
    const legalEntity = legalEntityRecord({ legalName: "Late Arrivals Ltd" });
    const payGroup = payGroupRecord({
      legalEntityId: legalEntity.id,
      name: "Weekly",
    });
    const schedule = scheduleRecord({ payGroupId: payGroup.id });

    await receive(db, scheduleEvent(schedule));

    expect(await listedOf(schedule.id)).toEqual([
      expect.objectContaining({
        payGroup: { id: payGroup.id, name: payGroup.id },
        legalEntity: null,
      }),
    ]);

    await receive(db, payGroupEvent("Pay group announced", payGroup));
    await receive(db, legalEntityEvent("Legal Entity announced", legalEntity));

    expect(await listedOf(schedule.id)).toEqual([
      expect.objectContaining({
        payGroup: { id: payGroup.id, name: "Weekly" },
        legalEntity: { id: legalEntity.id, name: "Late Arrivals Ltd" },
      }),
    ]);
  });

  it("starts the History of the Pay run and each Milestone with an added Change by System", async () => {
    const { payGroup } = await payGroupReceived();
    const schedule = scheduleRecord({ payGroupId: payGroup.id });

    await receive(db, scheduleEvent(schedule));

    const [payRun] = await listedOf(schedule.id);
    const { changes } = (await track.readPayRunHistory(payRun!.id))!;
    expect(changes).toHaveLength(4);
    expect(changes.every(({ kind }) => kind === "added")).toBe(true);
    expect(changes.every(({ by }) => by.id === SYSTEM.id)).toBe(true);
    expect(changes.find(({ record }) => record === "pay-run")).toMatchObject({
      recordId: payRun!.id,
      version: 1,
      after: {
        scheduleNumber: 1,
        payDate: "2027-01-29",
        periodFirstDay: "2027-01-01",
        periodLastDay: "2027-01-31",
      },
    });
    const inputsDue = payRun!.milestones[0]!;
    expect(
      changes.find(({ recordId }) => recordId === inputsDue.id),
    ).toMatchObject({
      record: "pay-run-milestone",
      version: 1,
      after: {
        name: "Inputs due",
        plannedDate: "2027-01-18",
        state: "pending",
        reason: null,
        completedAt: null,
      },
    });
  });
});
