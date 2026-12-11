// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Country } from "@poc/ui/lib/countries";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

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

/** A Pay group in `country` with Drafts for Dec 2026 to Feb 2027. */
async function threeDrafts(country: Country) {
  const added = await addSchedulablePayGroup(owner, data, country);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  await data.generateSchedules(added.payGroupId, {
    from: "2026-12-01",
    to: "2027-02-01",
  });
  return added;
}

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
    await owner
      .insertInto("workingWeeks")
      .values({
        id: newId(),
        country: "ES",
        days: [1, 2, 3, 4],
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    expect(Object.values(await outOfDate(payGroupId))).toEqual([
      true,
      true,
      true,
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
      outOfDate: [{ first: "2027-01-01", last: "2027-01-31" }],
    });
    expect(
      (await data.listSchedules(payGroupId)).every(
        ({ versions }) => versions.length === 0,
      ),
    ).toBe(true);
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
    await data.generateSchedules(payGroupId, range);
    await data.approveSchedules(
      payGroupId,
      Object.values(await draftIds(payGroupId)),
    );
    await holdCountryYears(owner, "NO", { 2026: { Nyttår: "2026-12-31" } }, 2);
    await data.generateSchedules(payGroupId, range);
    await holdCountryYears(owner, "NO", { 2026: {} }, 3);

    await asBob.generateSchedules(payGroupId, range);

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
});
