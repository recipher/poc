// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { receive } from "./receive.server.ts";

// The Pay groups section's data: the Pay groups Track holds a Pay run of,
// each with its Legal Entity, frequency and latest Pay run's status, and
// one Pay group's Pay runs, active then historical.

const db = await testDb<DB>();
const administrator = trackDataOf(db);

/** An Account, a Legal Entity of it and a Pay group of that, as Copies. */
async function payGroupOf({
  name = "Monthly",
  legalName = "Acme Payroll Ltd",
  accountName = "Acme Construction",
  archived = false,
}: {
  name?: string;
  legalName?: string;
  accountName?: string;
  archived?: boolean;
} = {}) {
  const account = accountRecord({ name: accountName });
  const legalEntity = legalEntityRecord({ legalName, accountId: account.id });
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    name,
    frequency: "four-weekly",
    archived,
  });
  await receive(db, accountEvent("Account added", account));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  return { account, legalEntity, payGroup };
}

/** A Pay run of `payGroupId` paid on `payDate`, its id. */
async function payRunOf(payGroupId: string, payDate: string) {
  const [, month] = payDate.split("-");
  const schedule = scheduleRecord({
    payGroupId,
    payDate,
    periodFirstDay: `2027-${month}-01`,
    periodLastDay: payDate,
  });
  await receive(db, scheduleEvent(schedule));
  const row = await db
    .selectFrom("payRuns")
    .select("id")
    .where("scheduleId", "=", schedule.id)
    .executeTakeFirstOrThrow();
  return row.id;
}

/** Completes every Milestone of the Pay run `id`, so it's historical. */
async function complete(id: string) {
  const payRun = await administrator.readPayRun(id);
  for (const milestone of payRun!.milestones) {
    await administrator.moveMilestone(id, milestone.id, { state: "completed" });
  }
}

/** The Pay groups listed for `options`, by id. */
async function listedIds(
  options?: Parameters<typeof administrator.listPayGroups>[0],
) {
  return (await administrator.listPayGroups(options)).payGroups.map(
    ({ id }) => id,
  );
}

describe("Pay groups", () => {
  it("lists the Pay groups with a Pay run, with their Legal Entity, Account and frequency", async () => {
    const { account, legalEntity, payGroup } = await payGroupOf({
      name: "Four-weekly staff",
    });
    const idle = await payGroupOf();
    await payRunOf(payGroup.id, "2027-01-29");

    const { payGroups } = await administrator.listPayGroups();
    expect(payGroups.map(({ id }) => id)).not.toContain(idle.payGroup.id);
    expect(payGroups.find(({ id }) => id === payGroup.id)).toEqual({
      id: payGroup.id,
      name: "Four-weekly staff",
      archived: false,
      frequency: "four-weekly",
      legalEntity: { id: legalEntity.id, name: "Acme Payroll Ltd" },
      account: { id: account.id, name: "Acme Construction" },
      latestStatus: "not-started",
    });
  });

  it("names a Pay group by its id while Track holds no Copy of it", async () => {
    const payGroupId = testId("P");
    await payRunOf(payGroupId, "2027-01-29");

    const { payGroups } = await administrator.listPayGroups();
    expect(payGroups.find(({ id }) => id === payGroupId)).toMatchObject({
      name: payGroupId,
      frequency: null,
      legalEntity: null,
      account: null,
    });
  });

  it("gives each the status of its Pay run with the latest Pay date", async () => {
    const { payGroup } = await payGroupOf();
    const january = await payRunOf(payGroup.id, "2027-01-29");
    const february = await payRunOf(payGroup.id, "2027-02-26");
    await complete(february);

    const listed = async () =>
      (await administrator.listPayGroups()).payGroups.find(
        ({ id }) => id === payGroup.id,
      )?.latestStatus;
    expect(await listed()).toBe("completed");

    await complete(january);
    await payRunOf(payGroup.id, "2027-03-26");
    expect(await listed()).toBe("not-started");
  });

  it("lists them by name", async () => {
    const zeta = await payGroupOf({ name: "Zeta weekly" });
    const alpha = await payGroupOf({ name: "Alpha weekly" });
    await payRunOf(zeta.payGroup.id, "2027-01-29");
    await payRunOf(alpha.payGroup.id, "2027-01-29");

    const ids = await listedIds();
    expect(ids.indexOf(alpha.payGroup.id)).toBeLessThan(
      ids.indexOf(zeta.payGroup.id),
    );
  });

  it("lists either the Archived Pay groups or the rest, never both, offering the same filters", async () => {
    const { payGroup, legalEntity } = await payGroupOf({ archived: true });
    const current = await payGroupOf();
    const uncopied = testId("P");
    for (const id of [payGroup.id, current.payGroup.id, uncopied]) {
      await payRunOf(id, "2027-01-29");
    }

    const rest = await administrator.listPayGroups();
    const archived = await administrator.listPayGroups({ archived: true });

    const restIds = rest.payGroups.map(({ id }) => id);
    expect(restIds).toEqual(
      expect.arrayContaining([current.payGroup.id, uncopied]),
    );
    expect(restIds).not.toContain(payGroup.id);
    const archivedIds = archived.payGroups.map(({ id }) => id);
    expect(archivedIds).toContain(payGroup.id);
    expect(archivedIds).not.toContain(current.payGroup.id);
    expect(archivedIds).not.toContain(uncopied);
    expect(archived.payGroups.every(({ archived }) => archived)).toBe(true);

    // So a filter in use keeps its name as Show Archived goes on and off.
    for (const { legalEntities } of [rest, archived]) {
      expect(legalEntities.map(({ id }) => id)).toEqual(
        expect.arrayContaining([legalEntity.id, current.legalEntity.id]),
      );
    }
    expect([rest.held, archived.held]).toEqual([true, true]);
  });

  it("searches by Pay group or Legal Entity name, ignoring case", async () => {
    const byName = await payGroupOf({ name: "Quokka hourly" });
    const byLegalName = await payGroupOf({ legalName: "Quokka Holdings plc" });
    const other = await payGroupOf({ name: "Wombat hourly" });
    for (const { payGroup } of [byName, byLegalName, other]) {
      await payRunOf(payGroup.id, "2027-01-29");
    }

    const ids = await listedIds({ query: "  quokka " });
    expect(ids).toEqual(
      expect.arrayContaining([byName.payGroup.id, byLegalName.payGroup.id]),
    );
    expect(ids).not.toContain(other.payGroup.id);
  });

  it("filters by Account and by Legal Entity, offering those it lists", async () => {
    const mine = await payGroupOf({ accountName: "Numbat Ltd" });
    const theirs = await payGroupOf({ accountName: "Bilby Ltd" });
    await payRunOf(mine.payGroup.id, "2027-01-29");
    await payRunOf(theirs.payGroup.id, "2027-01-29");

    expect(await listedIds({ accountId: mine.account.id })).toEqual([
      mine.payGroup.id,
    ]);
    expect(await listedIds({ legalEntityId: theirs.legalEntity.id })).toEqual([
      theirs.payGroup.id,
    ]);

    // The dropdowns offer every Account and Legal Entity the list holds,
    // whatever is picked.
    const { accounts, legalEntities } = await administrator.listPayGroups({
      accountId: mine.account.id,
    });
    expect(accounts).toEqual(
      expect.arrayContaining([
        { id: mine.account.id, name: "Numbat Ltd" },
        { id: theirs.account.id, name: "Bilby Ltd" },
      ]),
    );
    expect(legalEntities.map(({ id }) => id)).toEqual(
      expect.arrayContaining([mine.legalEntity.id, theirs.legalEntity.id]),
    );
  });

  it("lists none to anyone but an Administrator, and fails closed", async () => {
    const { payGroup } = await payGroupOf();
    await payRunOf(payGroup.id, "2027-01-29");
    const owner = trackDataOf(db, { grants: {} });

    expect(await owner.listPayGroups()).toEqual({
      held: false,
      payGroups: [],
      accounts: [],
      legalEntities: [],
    });
    expect(await owner.readPayGroup(payGroup.id)).toBeUndefined();
    const unanswered = trackDataOf(db, { unavailable: true });
    await expect(unanswered.listPayGroups()).rejects.toThrow(FgaUnavailable);
    await expect(unanswered.readPayGroup(payGroup.id)).rejects.toThrow(
      FgaUnavailable,
    );
  });
});

describe("A Pay group's page", () => {
  it("lists its Pay runs of every Cycle, active by Pay date ascending, then historical descending", async () => {
    const { payGroup, legalEntity, account } = await payGroupOf({
      name: "Monthly staff",
    });
    const march = await payRunOf(payGroup.id, "2027-03-26");
    const january = await payRunOf(payGroup.id, "2027-01-29");
    const february = await payRunOf(payGroup.id, "2027-02-26");
    const april = await payRunOf(payGroup.id, "2027-04-30");
    const supplementary = scheduleRecord({
      payGroupId: payGroup.id,
      supplementaryCycleId: testId("C"),
      payDate: "2027-02-15",
    });
    const offCycle = scheduleRecord({
      payGroupId: payGroup.id,
      offCycleId: testId("F"),
      periodFirstDay: null,
      periodLastDay: null,
      payDate: "2027-02-10",
    });
    await receive(db, scheduleEvent(supplementary));
    await receive(db, scheduleEvent(offCycle));
    await complete(january);
    await complete(february);
    await payRunOf(testId("P"), "2027-01-29");

    const page = await administrator.readPayGroup(payGroup.id);
    expect(page).toMatchObject({
      id: payGroup.id,
      name: "Monthly staff",
      archived: false,
      frequency: "four-weekly",
      legalEntity: { id: legalEntity.id, name: "Acme Payroll Ltd" },
      account: { id: account.id, name: "Acme Construction" },
    });
    expect(
      page!.payRuns.map(({ id, cycleKind, payDate }) => [
        id === march || id === january || id === february || id === april
          ? id
          : cycleKind,
        payDate,
      ]),
    ).toEqual([
      ["off-cycle", "2027-02-10"],
      ["supplementary", "2027-02-15"],
      [march, "2027-03-26"],
      [april, "2027-04-30"],
      [february, "2027-02-26"],
      [january, "2027-01-29"],
    ]);
  });

  it("opens no Pay group Track holds no Pay run of", async () => {
    const { payGroup } = await payGroupOf();

    expect(await administrator.readPayGroup(payGroup.id)).toBeUndefined();
    expect(await administrator.readPayGroup(testId("P"))).toBeUndefined();
  });

  it("scopes the Pay runs list to it, in the same order, with every view", async () => {
    const { payGroup } = await payGroupOf();
    const january = await payRunOf(payGroup.id, "2027-01-29");
    const february = await payRunOf(payGroup.id, "2027-02-26");
    const march = await payRunOf(payGroup.id, "2027-03-26");
    await complete(january);
    await payRunOf(testId("P"), "2027-02-26");

    const ids = async (view: "active" | "historical" | "all") =>
      (await administrator.listPayRuns({ view, payGroupId: payGroup.id })).map(
        ({ id }) => id,
      );
    expect(await ids("all")).toEqual([february, march, january]);
    expect(await ids("active")).toEqual([february, march]);
    expect(await ids("historical")).toEqual([january]);
  });
});
