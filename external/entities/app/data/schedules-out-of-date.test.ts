// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Country } from "@poc/ui/lib/countries";
import type { LegalEntityEvent, WorkingWeekEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../test/receive.ts";
import {
  addAccountPayGroup,
  addOperationsTeamIn,
  addSchedulablePayGroup,
  addSupplementaryCycle,
  fundingByOperationsTeam,
  holdCountryYears,
  listedDrafts,
  receiveAccount,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The cases add Legal Entities, generate their Schedules, then change what
// they were made from, discard or approve them, so they get their own
// database. Each uses a Country of its own, with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());
const asBob = createEntitiesData(db, bob, memoryPublisher<LegalEntityEvent>());

/** Today: Friday 11 December 2026, so Dec 2026 is the first period. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The History of the Pay group's Schedules for the period starting `first`. */
async function changesOf(payGroupId: string, first: string) {
  const { changes } = await readHistory(db, {
    record: "schedule",
    id: `${payGroupId}/${first}`,
  });
  return changes;
}

/** The ids of the Pay group's Drafts, by their periods' first days. */
async function draftIds(payGroupId: string) {
  return Object.fromEntries(
    (await data.listSchedules(payGroupId))
      .filter(({ draft }) => draft)
      .map(({ first, draft }) => [first, draft!.id]),
  );
}

/** Whether each of the Pay group's Drafts is Out of date, by first day. */
async function outOfDate(payGroupId: string) {
  return Object.fromEntries(
    (await data.listSchedules(payGroupId))
      .filter(({ draft }) => draft)
      .map(({ first, draft }) => [first, draft!.outOfDate]),
  );
}

/**
 * A Pay group in `country` with Drafts for Dec 2026 to Feb 2027, operated
 * by `operationsTeamId`, should it be given.
 */
async function threeDrafts(country: Country, operationsTeamId?: string) {
  const added = await addSchedulablePayGroup(owner, data, country, {
    operationsTeamId,
  });
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(added.payGroupId), {
    from: "2026-12-01",
    to: "2027-02-01",
  });
  return added;
}

/** Holidays' `Working week changed`, for `country` at `version`. */
const workingWeekChanged = (
  country: Country,
  days: number[],
  version: number,
  removed = false,
): WorkingWeekEvent => ({
  source: "poc.holidays",
  detailType: "Working week changed",
  detail: {
    id: newId(),
    by: SYSTEM,
    workingWeek: {
      id: newId(),
      country,
      days,
      removed,
      version,
      updatedAt: "2026-12-11T12:00:00.000Z",
      updatedBy: SYSTEM,
    },
  },
});

/** The Working weeks the Pay group's December Draft was made with. */
const decemberWorkingWeeks = async (payGroupId: string) =>
  (
    await db
      .selectFrom("schedules")
      .select("workingWeeks")
      .where("payGroupId", "=", payGroupId)
      .where("periodFirstDay", "=", "2026-12-01")
      .executeTakeFirstOrThrow()
  ).workingWeeks;

describe("Out of date Drafts", () => {
  it("are none while a Draft's inputs are as they were", async () => {
    const { payGroupId } = await threeDrafts("FR");

    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": false,
      "2027-02-01": false,
    });
  });

  it("are those a changed Holiday or Working week would calculate differently", async () => {
    const { payGroupId } = await threeDrafts("ES");
    // January's Pay date is a Holiday now.
    await holdCountryYears(owner, "ES", { 2027: { Enero: "2027-01-29" } }, 2);

    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": true,
      "2027-02-01": false,
    });

    // A Working week of its own, Monday to Thursday, for every Draft.
    await receive(db, workingWeekChanged("ES", [1, 2, 3, 4], 1));
    expect(Object.values(await outOfDate(payGroupId))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("are none while the Working week held from Entities' own is Holidays' first too", async () => {
    const { payGroupId } = await threeDrafts("SA");
    expect(await decemberWorkingWeeks(payGroupId)).toContainEqual({
      country: "SA",
      days: [1, 2, 3, 4, 7],
    });

    await receive(db, workingWeekChanged("SA", [1, 2, 3, 4, 7], 1));
    expect(Object.values(await outOfDate(payGroupId))).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("are all of a Country's once its Working week is removed, which then counts Monday to Friday", async () => {
    const { payGroupId } = await threeDrafts("KW");

    // Whatever days a removed one carries.
    await receive(db, workingWeekChanged("KW", [1, 2, 3, 4, 7], 1, true));
    expect(Object.values(await outOfDate(payGroupId))).toEqual([
      true,
      true,
      true,
    ]);

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });
    expect(await decemberWorkingWeeks(payGroupId)).toContainEqual({
      country: "KW",
      days: [1, 2, 3, 4, 5],
    });
  });

  it("aren't those of a Country whose Working week is changed in Entities, as only Holidays' count", async () => {
    const { payGroupId } = await threeDrafts("BH");

    expect((await data.setWorkingDay("BH", 7, false)).ok).toBe(true);

    expect(Object.values(await outOfDate(payGroupId))).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("include a Draft whose Country-year is no longer held", async () => {
    const { payGroupId } = await threeDrafts("IT");
    await owner
      .deleteFrom("holidayCountryYears")
      .where("country", "=", "IT")
      .where("year", "=", 2026)
      .execute();

    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": true,
      "2027-01-01": false,
      "2027-02-01": false,
    });
  });

  it("can't be approved: nothing is, and the refusal names them", async () => {
    const { payGroupId } = await threeDrafts("BE");
    await holdCountryYears(owner, "BE", { 2027: { Janvier: "2027-01-29" } }, 2);

    expect(
      await data.approveSchedules(
        payGroupId,
        Object.values(await draftIds(payGroupId)),
      ),
    ).toEqual({
      ok: false,
      failure: "outOfDate",
      outOfDate: [
        {
          kind: "cycle",
          cycle: regularCycleOf(payGroupId),
          first: "2027-01-01",
          last: "2027-01-31",
        },
      ],
    });
    expect(
      (await data.listSchedules(payGroupId)).every(
        ({ versions }) => versions.length === 0,
      ),
    ).toBe(true);
  });
});

describe("Out of date Drafts of a Pay group operated by an Operations team", () => {
  /**
   * A Legal Entity in PT, operated by a team in PL, whose Funding the team
   * keeps: Dec 2026 Live, Jan and Feb 2027 Drafts. The team's id, and the
   * Pay group's.
   */
  async function operated() {
    const team = await addOperationsTeamIn(data, "PL");
    const added = await addSchedulablePayGroup(owner, data, "PT", {
      operationsTeamId: team,
    });
    for (const country of ["PT", "PL", "HU"] as const) {
      await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    }
    await fundingByOperationsTeam(data, added.milestoneSetId);
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });
    await data.approveSchedules(
      added.payGroupId,
      Object.values(await draftIds(added.payGroupId)),
    );
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2027-01-01",
      to: "2027-02-01",
    });
    return { ...added, team };
  }

  /** The Operations team the Pay group's Live Dec 2026 Schedule keeps. */
  async function liveTeam(payGroupId: string) {
    const [december] = await data.listSchedules(payGroupId);
    return december!.versions[0]!.inputs.parties.operationsTeam;
  }

  /** Saves the team `id`'s Country and Region, keeping its name. */
  async function moveTeam(id: string, country: Country, region: string | null) {
    const team = (await data.findOperationsTeam(id))!;
    const edited = await data.editOperationsTeam(id, {
      name: team.name,
      country,
      region,
    });
    if (!edited.ok) throw new Error(edited.failure);
  }

  it("are none while the team is as it was", async () => {
    const { payGroupId } = await operated();

    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": false,
      "2027-02-01": false,
    });
  });

  it("are every one once the Legal Entity has another team, Live Schedules keeping the one they had", async () => {
    const { payGroupId, legalEntityId, team } = await operated();
    const other = await addOperationsTeamIn(data, "PL");
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: other })
      .where("id", "=", legalEntityId)
      .execute();

    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": true,
      "2027-02-01": true,
    });
    expect(await liveTeam(payGroupId)).toEqual({
      id: team,
      country: "PL",
      region: null,
    });
  });

  it("are every one once the team's Country changes, Live Schedules keeping the one they had", async () => {
    const { payGroupId, team } = await operated();
    await moveTeam(team, "HU", null);

    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": true,
      "2027-02-01": true,
    });
    expect(await liveTeam(payGroupId)).toEqual({
      id: team,
      country: "PL",
      region: null,
    });
  });

  it("are every one once the team's Region changes", async () => {
    const { payGroupId, team } = await operated();
    await moveTeam(team, "PL", "PL-14");

    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": true,
      "2027-02-01": true,
    });
  });

  it("are none, for a set whose Milestones don't need the team, once it changes", async () => {
    const team = await addOperationsTeamIn(data, "PL");
    const { payGroupId } = await threeDrafts("PT", team);
    await moveTeam(team, "HU", null);

    expect(Object.values(await outOfDate(payGroupId))).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("Out of date Drafts, as a Legal Entity's Closures change", () => {
  it("are those a Closure added in their span affects, and none once it's removed, Live Schedules never moving", async () => {
    const { payGroupId, legalEntityId } = await threeDrafts("LT");
    const legalEntity = { party: "legalEntity", id: legalEntityId } as const;
    await data.approveSchedules(payGroupId, [
      (await draftIds(payGroupId))["2026-12-01"]!,
    ]);
    const [december] = await data.listSchedules(payGroupId);
    const live = december!.versions[0]!;

    // Not in any Schedule's span.
    await data.addClosure(legalEntity, { date: "2027-01-15", name: null });
    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": false,
      "2027-02-01": false,
    });

    // Live December's Pay date, and January's.
    await data.addClosure(legalEntity, { date: "2026-12-31", name: null });
    await data.addClosure(legalEntity, { date: "2027-01-29", name: "Audit" });
    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": true,
      "2027-02-01": false,
    });
    const [decemberNow] = await data.listSchedules(payGroupId);
    expect(decemberNow!.versions[0]!).toEqual(live);

    await data.removeClosure(legalEntity, "2027-01-29");
    expect(await outOfDate(payGroupId)).toEqual({
      "2027-01-01": false,
      "2027-02-01": false,
    });
  });
});

describe("Out of date Drafts, as a Legal Entity's Worked Holidays change", () => {
  it("are those a Worked Holiday added in their span affects, and none once it's removed", async () => {
    const { payGroupId, legalEntityId } = await threeDrafts("RO");
    const legalEntity = { party: "legalEntity", id: legalEntityId } as const;

    // Not in any Schedule's span.
    await data.addWorkedHoliday(legalEntity, "2027-01-15");
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": false,
      "2027-02-01": false,
    });

    // January's Pay date, though no Holiday is on it.
    await data.addWorkedHoliday(legalEntity, "2027-01-29");
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": true,
      "2027-02-01": false,
    });

    await data.removeWorkedHoliday(legalEntity, "2027-01-29");
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": false,
      "2027-02-01": false,
    });
  });
});

describe("Out of date Drafts, as an Account's Closures and Worked Holidays change by its Events", () => {
  it("are those a change in their span affects, and none once an Event no longer carries it", async () => {
    const { payGroupId, accountId } = await addAccountPayGroup(
      owner,
      data,
      "AL",
    );
    await holdCountryYears(owner, "AL", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });
    const account = { id: accountId, country: "AL" } as const;

    // Not in any Schedule's span.
    await receiveAccount(db, {
      ...account,
      version: 2,
      closures: [{ date: "2027-01-15", name: null }],
    });
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": false,
      "2027-02-01": false,
    });

    // January's Funding closed, and February's Pay date worked, though no
    // Holiday is on it.
    await receiveAccount(db, {
      ...account,
      version: 3,
      closures: [
        { date: "2027-01-15", name: null },
        { date: "2027-01-27", name: "Stocktake" },
      ],
      workedHolidays: [{ date: "2027-02-26" }],
    });
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": true,
      "2027-02-01": true,
    });

    await receiveAccount(db, { ...account, version: 4 });
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": false,
      "2027-02-01": false,
    });
  });
});

describe("discardSchedules", () => {
  it("removes each chosen Draft, with a `discarded` Change, from its dates to none, saying why", async () => {
    const { payGroupId } = await threeDrafts("AT");
    const ids = await draftIds(payGroupId);

    const discarded = await asBob.discardSchedules(payGroupId, [
      ids["2026-12-01"]!,
      ids["2027-02-01"]!,
    ]);

    expect(discarded).toEqual({
      ok: true,
      value: [{ first: "2026-12-01" }, { first: "2027-02-01" }],
    });
    expect(Object.keys(await draftIds(payGroupId))).toEqual(["2027-01-01"]);
    expect((await changesOf(payGroupId, "2026-12-01"))[0]).toEqual(
      expect.objectContaining({
        kind: "discarded",
        version: 2,
        by: bob,
        reason: "Discarded",
        before: {
          dates: [
            {
              milestone: "Funding",
              gapAlone: "2026-12-29",
              landed: "2026-12-29",
            },
            {
              milestone: "Pay date",
              gapAlone: "2026-12-31",
              landed: "2026-12-31",
            },
          ],
        },
        after: {},
      }),
    );
  });

  it("discards nothing if a chosen Draft is gone, or its Pay group or Legal Entity is Archived", async () => {
    const { payGroupId, legalEntityId } = await threeDrafts("SE");
    const ids = Object.values(await draftIds(payGroupId));
    await data.discardSchedules(payGroupId, [ids[0]!]);

    expect(await data.discardSchedules(payGroupId, ids)).toEqual({
      ok: false,
      failure: "changed",
    });
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", legalEntityId)
      .execute();
    expect(await data.discardSchedules(payGroupId, ids.slice(1))).toEqual({
      ok: false,
      failure: "legalEntityArchived",
    });
    expect(await data.discardSchedules(legalEntityId, [])).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(Object.keys(await draftIds(payGroupId))).toHaveLength(2);
  });

  it("credits a Draft a Generation finds matching Live to whoever ran it", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "NO");
    await holdCountryYears(owner, "NO", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2026-12-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await data.approveSchedules(
      payGroupId,
      Object.values(await draftIds(payGroupId)),
    );
    await holdCountryYears(owner, "NO", { 2026: { Nyttår: "2026-12-31" } }, 2);
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await holdCountryYears(owner, "NO", { 2026: {} }, 3);

    await asBob.generateSchedules(regularCycleOf(payGroupId), range);

    const [latest, ...earlier] = await changesOf(payGroupId, "2026-12-01");
    expect(latest).toEqual(
      expect.objectContaining({
        kind: "discarded",
        by: bob,
        reason: "Matched Live",
        after: {},
      }),
    );
    expect(earlier.map(({ kind }) => kind)).toEqual([
      "generated",
      "approved",
      "generated",
    ]);
  });
});

describe("the Schedules list's counts", () => {
  it("give each Pay group's Drafts and how many are Out of date", async () => {
    const { payGroupId } = await threeDrafts("CZ");
    await holdCountryYears(owner, "CZ", { 2027: { Leden: "2027-01-29" } }, 2);
    const legalName = (
      await owner
        .selectFrom("payGroups")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .select("legalName")
        .where("payGroups.id", "=", payGroupId)
        .executeTakeFirstOrThrow()
    ).legalName;

    const { legalEntities } = await data.searchSchedules(legalName);

    expect(legalEntities[0]!.payGroups).toEqual([
      expect.objectContaining({ id: payGroupId, drafts: 3, outOfDate: 1 }),
    ]);
  });

  it("count every Cycle's Drafts and Out of date ones", async () => {
    const added = await threeDrafts("EE");
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    // January's Regular Draft and the quarter to March's.
    await holdCountryYears(
      owner,
      "EE",
      { 2027: { Talv: "2027-01-29", Kevad: "2027-03-31" } },
      2,
    );

    expect(await listedDrafts(owner, data, added.legalEntityId)).toEqual({
      drafts: 5,
      outOfDate: 2,
    });
  });
});

describe("Out of date Drafts, as a Payroll provider's Closures and Worked Holidays change", () => {
  it("are those one added in their span affects, and none once it's removed", async () => {
    const { payGroupId, payrollProviderId } = await threeDrafts("SK");
    const payrollProvider = {
      party: "payrollProvider",
      id: payrollProviderId,
    } as const;
    const none = {
      "2026-12-01": false,
      "2027-01-01": false,
      "2027-02-01": false,
    };

    // Not in any Schedule's span.
    await data.addClosure(payrollProvider, { date: "2027-01-20", name: null });
    expect(await outOfDate(payGroupId)).toEqual(none);

    // January's Funding, and February's, though no Holiday is on it.
    await data.addClosure(payrollProvider, { date: "2027-01-27", name: null });
    await data.addWorkedHoliday(payrollProvider, "2027-02-24");
    expect(await outOfDate(payGroupId)).toEqual({
      "2026-12-01": false,
      "2027-01-01": true,
      "2027-02-01": true,
    });

    await data.removeClosure(payrollProvider, "2027-01-27");
    await data.removeWorkedHoliday(payrollProvider, "2027-02-24");
    expect(await outOfDate(payGroupId)).toEqual(none);
  });
});
