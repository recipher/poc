// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  addAccountPayGroup,
  addOperationsTeamIn,
  addSchedulablePayGroup,
  addSupplementaryCycle,
  fundingByOperationsTeam,
  holdCountryYears,
  receiveAccount,
} from "../test/schedules.ts";
import { generateSchedulesIn } from "./schedule-generation.server.ts";
import { applyCountryYears } from "./holiday-country-years.server.ts";
import {
  createEntitiesData,
  type EntitiesData,
} from "./legal-entities.server.ts";
import { regularCycleOf, type CycleKey } from "../lib/schedules/schedule-keys";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

type Generated = Awaited<ReturnType<EntitiesData["generateSchedules"]>>;

async function changesOf(payGroupId: string, first: string) {
  const { changes } = await readHistory(db, {
    record: "schedule",
    id: `${payGroupId}/${first}`,
  });
  return changes;
}

/** Each Draft's landed dates, by its period's first day. */
async function landed(payGroupId: string) {
  return Object.fromEntries(
    (await data.listDrafts(payGroupId)).map(({ first, dates }) => [
      first,
      dates.map((date) => date.landed),
    ]),
  );
}

/** What the Generation did to each period. */
function outcomesOf(generated: Generated) {
  if (!generated.ok) throw new Error(generated.failure);
  return generated.value.outcomes;
}

/**
 * Makes the Pay group's Draft for the period starting `first` Live, as
 * approving will.
 */
async function makeLive(payGroupId: string, first: string) {
  await owner
    .updateTable("schedules")
    .set({
      state: "live",
      number: 1,
      approvedAt: new Date(),
      approvedBy: alice,
    })
    .where("payGroupId", "=", payGroupId)
    .where("periodFirstDay", "=", first)
    .where("state", "=", "draft")
    .execute();
}

/** Waits until `count` of this database's connections wait on a lock. */
async function waitingOnLocks(count: number) {
  await expect
    .poll(async () => {
      const { rows } = await sql<{ waiting: number }>`
        select count(distinct pid)::int as waiting from pg_locks
        where not granted and pid in (
          select pid from pg_stat_activity where datname = current_database()
        )`.execute(owner);
      return rows[0]!.waiting;
    })
    .toBe(count);
}

/** Funding and the Pay date of Dec 2026, on a calendar with no Holidays. */
const plainDecember = [
  { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-29" },
  { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
];

describe("generateSchedules", () => {
  it("drafts each period of the range, by the User, moving dates off Holidays and weekends", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "FR");
    await holdCountryYears(owner, "FR", {
      2026: { "Year’s end": "2026-12-31" },
      2027: {},
    });

    const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });

    expect(generated).toEqual({
      ok: true,
      value: expect.objectContaining({
        payGroupId,
        from: "2026-12-01",
        to: "2027-02-01",
        madeBy: alice,
        outcomes: [
          { first: "2026-12-01", kind: "drafted" },
          { first: "2027-01-01", kind: "drafted" },
          { first: "2027-02-01", kind: "drafted" },
        ],
      }),
    });
    expect(await data.listDrafts(payGroupId)).toEqual([
      {
        first: "2026-12-01",
        last: "2026-12-31",
        dates: [
          {
            milestone: "Funding",
            gapAlone: "2026-12-28",
            landed: "2026-12-28",
          },
          {
            milestone: "Pay date",
            gapAlone: "2026-12-31",
            landed: "2026-12-30",
          },
        ],
      },
      {
        first: "2027-01-01",
        last: "2027-01-31",
        dates: [
          {
            milestone: "Funding",
            gapAlone: "2027-01-27",
            landed: "2027-01-27",
          },
          {
            milestone: "Pay date",
            gapAlone: "2027-01-31",
            landed: "2027-01-29",
          },
        ],
      },
      {
        first: "2027-02-01",
        last: "2027-02-28",
        dates: [
          {
            milestone: "Funding",
            gapAlone: "2027-02-24",
            landed: "2027-02-24",
          },
          {
            milestone: "Pay date",
            gapAlone: "2027-02-28",
            landed: "2027-02-26",
          },
        ],
      },
    ]);
  });

  it("records each new Draft's `generated` Change, by the User, with its dates after", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "ES");
    await holdCountryYears(owner, "ES", { 2026: {}, 2027: {} });

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    expect(await changesOf(payGroupId, "2026-12-01")).toEqual([
      expect.objectContaining({
        kind: "generated",
        version: 1,
        by: alice,
        before: null,
        after: { dates: plainDecember },
      }),
    ]);
  });

  it("keeps a Draft that matches, moving it to the new Generation, with no Change", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "IT");
    await holdCountryYears(owner, "IT", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2027-01-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), range);

    const again = await data.generateSchedules(
      regularCycleOf(payGroupId),
      range,
    );

    expect(outcomesOf(again)).toEqual([
      { first: "2026-12-01", kind: "kept" },
      { first: "2027-01-01", kind: "kept" },
    ]);
    const { generationId } = await owner
      .selectFrom("schedules")
      .select("generationId")
      .where("payGroupId", "=", payGroupId)
      .where("periodFirstDay", "=", "2026-12-01")
      .executeTakeFirstOrThrow();
    expect(generationId).toBe(again.ok && again.value.id);
    expect(await changesOf(payGroupId, "2026-12-01")).toHaveLength(1);
  });

  it("replaces a Draft that no longer matches, with a `generated` Change from its dates to the new ones", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "BE");
    await holdCountryYears(owner, "BE", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2027-01-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await holdCountryYears(
      owner,
      "BE",
      { 2026: { "Old Year": "2026-12-31" } },
      2,
    );

    const again = await data.generateSchedules(
      regularCycleOf(payGroupId),
      range,
    );

    expect(outcomesOf(again)).toEqual([
      { first: "2026-12-01", kind: "drafted" },
      { first: "2027-01-01", kind: "kept" },
    ]);
    expect(await landed(payGroupId)).toEqual({
      "2026-12-01": ["2026-12-28", "2026-12-30"],
      "2027-01-01": ["2027-01-27", "2027-01-29"],
    });
    expect(await changesOf(payGroupId, "2026-12-01")).toEqual([
      expect.objectContaining({
        kind: "generated",
        version: 2,
        before: { dates: plainDecember },
        after: {
          dates: [
            {
              milestone: "Funding",
              gapAlone: "2026-12-28",
              landed: "2026-12-28",
            },
            {
              milestone: "Pay date",
              gapAlone: "2026-12-31",
              landed: "2026-12-30",
            },
          ],
        },
      }),
      expect.objectContaining({ kind: "generated", version: 1 }),
    ]);
  });

  it("skips a period it can't calculate, with its reasons, leaving its Draft as it was", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "AT");
    await holdCountryYears(owner, "AT", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });
    // No longer held, as only the owner can make it.
    await owner
      .deleteFrom("holidayCountryYears")
      .where("country", "=", "AT")
      .where("year", "=", 2026)
      .execute();

    const again = await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });

    expect(outcomesOf(again)).toEqual([
      {
        first: "2026-12-01",
        kind: "skipped",
        reasons: [{ kind: "missing-country-year", country: "AT", year: 2026 }],
      },
      { first: "2027-01-01", kind: "drafted" },
    ]);
    expect(await landed(payGroupId)).toEqual({
      "2026-12-01": ["2026-12-29", "2026-12-31"],
      "2027-01-01": ["2027-01-27", "2027-01-29"],
    });
    expect(await changesOf(payGroupId, "2026-12-01")).toHaveLength(1);
  });

  it("lands an Operations team's Milestone on a working day for the team, its Region's Holidays too", async () => {
    // The team's in Geneva, whose Holiday is Tue 29 Dec; Zurich's, Mon 28
    // Dec, isn't the team's.
    const team = await addOperationsTeamIn(data, "CH", "CH-GE");
    const { payGroupId, milestoneSetId } = await addSchedulablePayGroup(
      owner,
      data,
      "DE",
      { operationsTeamId: team },
    );
    await holdCountryYears(owner, "DE", { 2026: {}, 2027: {} });
    await applyCountryYears(owner, [
      {
        country: "CH",
        year: 2026,
        version: 1,
        holidays: [
          { name: "Geneva Day", date: "2026-12-29", regions: ["CH-GE"] },
          { name: "Zurich Day", date: "2026-12-28", regions: ["CH-ZH"] },
        ],
      },
      { country: "CH", year: 2027, version: 1, holidays: [] },
    ]);
    await fundingByOperationsTeam(data, milestoneSetId);

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    const [draft] = await data.listDrafts(payGroupId);
    expect(draft!.dates).toEqual([
      { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-28" },
      { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
    ]);
    const [listed] = await data.listSchedules(payGroupId);
    expect(listed!.draft!.inputs.parties).toEqual({
      legalEntity: { id: expect.any(String), country: "DE", region: null },
      operationsTeam: { id: team, country: "CH", region: "CH-GE" },
    });
  });

  it("skips each period whose Milestone has only the Operations team as its Party when the Legal Entity has none, naming it missing", async () => {
    const { payGroupId, legalEntityId, milestoneSetId } =
      await addSchedulablePayGroup(owner, data, "IS");
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: null })
      .where("id", "=", legalEntityId)
      .execute();
    await holdCountryYears(owner, "IS", { 2026: {}, 2027: {} });
    await fundingByOperationsTeam(data, milestoneSetId);

    const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });

    const missing = [{ kind: "missing-party", party: "operationsTeam" }];
    expect(outcomesOf(generated)).toEqual([
      { first: "2026-12-01", kind: "skipped", reasons: missing },
      { first: "2027-01-01", kind: "skipped", reasons: missing },
    ]);
    expect(await landed(payGroupId)).toEqual({});
  });

  it("skips a period whose Milestone has the Operations team with another Party when the Legal Entity has none", async () => {
    const { payGroupId, legalEntityId, milestoneSetId } =
      await addSchedulablePayGroup(owner, data, "LI");
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: null })
      .where("id", "=", legalEntityId)
      .execute();
    await holdCountryYears(owner, "LI", { 2026: {}, 2027: {} });
    await fundingByOperationsTeam(data, milestoneSetId, {
      withLegalEntity: true,
    });

    const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    expect(outcomesOf(generated)).toEqual([
      {
        first: "2026-12-01",
        kind: "skipped",
        reasons: [{ kind: "missing-party", party: "operationsTeam" }],
      },
    ]);
    expect(await landed(payGroupId)).toEqual({});
  });

  it("makes no Draft for a period that matches its Live Schedule, discarding the one it had", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "DK");
    await holdCountryYears(owner, "DK", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2026-12-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await makeLive(payGroupId, "2026-12-01");
    await holdCountryYears(owner, "DK", { 2026: { Nytår: "2026-12-31" } }, 2);
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await holdCountryYears(owner, "DK", { 2026: {} }, 3);

    const again = await data.generateSchedules(
      regularCycleOf(payGroupId),
      range,
    );

    expect(outcomesOf(again)).toEqual([
      { first: "2026-12-01", kind: "unchanged" },
    ]);
    expect(await data.listDrafts(payGroupId)).toEqual([]);
    expect((await changesOf(payGroupId, "2026-12-01"))[0]).toEqual(
      expect.objectContaining({
        kind: "discarded",
        version: 3,
        by: alice,
        reason: "Matched Live",
        before: {
          dates: [
            {
              milestone: "Funding",
              gapAlone: "2026-12-28",
              landed: "2026-12-28",
            },
            {
              milestone: "Pay date",
              gapAlone: "2026-12-31",
              landed: "2026-12-30",
            },
          ],
        },
        after: {},
      }),
    );
  });

  it("refuses a range outside the periods from today's to the end of next year", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "FI");

    for (const range of [
      { from: "2026-11-01", to: "2026-12-01" },
      { from: "2027-12-01", to: "2028-01-01" },
      { from: "2027-02-01", to: "2027-01-01" },
      { from: "2027-01-02", to: "2027-02-01" },
    ]) {
      expect(
        await data.generateSchedules(regularCycleOf(payGroupId), range),
      ).toEqual({
        ok: false,
        failure: "outOfRange",
      });
    }
    expect(await data.listDrafts(payGroupId)).toEqual([]);
  });

  it("refuses an Archived Pay group or Legal Entity, and an unknown one", async () => {
    const range = { from: "2026-12-01", to: "2026-12-01" };
    const archivedPayGroup = await addSchedulablePayGroup(owner, data, "SE");
    const archivedLegalEntity = await addSchedulablePayGroup(owner, data, "SE");
    await holdCountryYears(owner, "SE", { 2026: {}, 2027: {} });
    await owner
      .updateTable("payGroups")
      .set({ archived: true })
      .where("id", "=", archivedPayGroup.payGroupId)
      .execute();
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", archivedLegalEntity.legalEntityId)
      .execute();

    expect(
      await data.generateSchedules(
        regularCycleOf(archivedPayGroup.payGroupId),
        range,
      ),
    ).toEqual({ ok: false, failure: "payGroupArchived" });
    expect(
      await data.generateSchedules(
        regularCycleOf(archivedLegalEntity.payGroupId),
        range,
      ),
    ).toEqual({ ok: false, failure: "legalEntityArchived" });
    expect(
      await data.generateSchedules(
        regularCycleOf(archivedLegalEntity.legalEntityId),
        range,
      ),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.listDrafts(archivedPayGroup.payGroupId)).toEqual([]);
    expect(await data.listDrafts(archivedLegalEntity.payGroupId)).toEqual([]);
  });

  it("runs two Generations for one Pay group one after the other", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "NO");
    await holdCountryYears(owner, "NO", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2027-01-01" };

    // The Pay group's row held, so both Generations start before either
    // can run.
    let generating: Promise<Generated[]> | undefined;
    await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("payGroups")
        .select("id")
        .where("id", "=", payGroupId)
        .forUpdate()
        .execute();
      generating = Promise.all([
        data.generateSchedules(regularCycleOf(payGroupId), range),
        data.generateSchedules(regularCycleOf(payGroupId), range),
      ]);
      await waitingOnLocks(2);
    });
    const results = await generating!;

    expect(
      results.map((generated) => outcomesOf(generated).map(({ kind }) => kind)),
    ).toEqual(
      expect.arrayContaining([
        ["drafted", "drafted"],
        ["kept", "kept"],
      ]),
    );
    expect(await data.listDrafts(payGroupId)).toHaveLength(2);
  });
});

describe("generateSchedulesIn", () => {
  it("leaves no Generation, Draft or Change when its caller's transaction rolls back", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PT");
    await holdCountryYears(owner, "PT", { 2026: {}, 2027: {} });
    const callersOwnWriteFailed = new Error("The caller's own write failed");

    let generated: Generated | undefined;
    await expect(
      db.transaction().execute(async (trx) => {
        generated = await generateSchedulesIn(
          trx,
          alice,
          regularCycleOf(payGroupId),
          { from: "2026-12-01", to: "2026-12-01" },
        );
        throw callersOwnWriteFailed;
      }),
    ).rejects.toBe(callersOwnWriteFailed);

    expect(outcomesOf(generated!)).toEqual([
      { first: "2026-12-01", kind: "drafted" },
    ]);
    expect(await data.listGenerations(payGroupId)).toEqual([]);
    expect(await data.listDrafts(payGroupId)).toEqual([]);
    expect(await changesOf(payGroupId, "2026-12-01")).toEqual([]);
  });
});

describe("generateSchedules, with Closures", () => {
  it("lands the Pay date off the Legal Entity's Closures and the Payroll provider's Milestones off its own, copying those in each Schedule's span", async () => {
    const { legalEntityId, payGroupId, payrollProviderId } =
      await addSchedulablePayGroup(owner, data, "LU");
    await holdCountryYears(owner, "LU", { 2026: {}, 2027: {} });
    const legalEntity = { party: "legalEntity", id: legalEntityId } as const;
    // The Pay date and Funding's day in December, and a day in neither span.
    await data.addClosure(legalEntity, {
      date: "2026-12-31",
      name: "Year end",
    });
    await data.addClosure(legalEntity, { date: "2026-12-28", name: null });
    await data.addClosure(legalEntity, { date: "2027-03-05", name: null });
    // Funding's day in January, kept by the Payroll provider.
    await owner
      .insertInto("closures")
      .values({
        id: newId(),
        payrollProviderId,
        date: "2027-01-27",
        name: "Audit",
        createdBy: SYSTEM,
      })
      .execute();

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });

    const drafts = await data.listDrafts(payGroupId);
    expect(drafts.map(({ dates }) => dates)).toEqual([
      [
        { milestone: "Funding", gapAlone: "2026-12-28", landed: "2026-12-28" },
        { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-30" },
      ],
      [
        { milestone: "Funding", gapAlone: "2027-01-27", landed: "2027-01-26" },
        { milestone: "Pay date", gapAlone: "2027-01-31", landed: "2027-01-29" },
      ],
    ]);
    const [december, january] = (await data.listSchedules(payGroupId)).map(
      ({ draft }) => draft!.inputs.parties,
    );
    expect(december).toEqual({
      legalEntity: expect.objectContaining({
        id: legalEntityId,
        closures: [
          { date: "2026-12-28", name: null },
          { date: "2026-12-31", name: "Year end" },
        ],
      }),
      payrollProvider: { id: payrollProviderId, country: "LU", region: null },
    });
    expect(january).toEqual({
      legalEntity: { id: legalEntityId, country: "LU", region: null },
      payrollProvider: expect.objectContaining({
        closures: [{ date: "2027-01-27", name: "Audit" }],
      }),
    });
  });
});

describe("generateSchedules, with Worked Holidays", () => {
  it("lands the Pay date on a Holiday the Legal Entity works, but not a Milestone only the Payroll provider keeps, copying them in each Schedule's span", async () => {
    const { legalEntityId, payGroupId, payrollProviderId } =
      await addSchedulablePayGroup(owner, data, "BG");
    await holdCountryYears(owner, "BG", {
      2026: { "Year's End": "2026-12-31" },
      2027: { "Audit Day": "2027-01-27" },
    });
    const legalEntity = { party: "legalEntity", id: legalEntityId } as const;
    // December's Pay date, January's Funding, and a day in neither span.
    for (const date of ["2026-12-31", "2027-01-27", "2027-03-05"]) {
      await data.addWorkedHoliday(legalEntity, date);
    }

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });

    const drafts = await data.listDrafts(payGroupId);
    expect(drafts.map(({ dates }) => dates)).toEqual([
      [
        { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-29" },
        { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
      ],
      [
        { milestone: "Funding", gapAlone: "2027-01-27", landed: "2027-01-26" },
        { milestone: "Pay date", gapAlone: "2027-01-31", landed: "2027-01-29" },
      ],
    ]);
    const [december, january] = (await data.listSchedules(payGroupId)).map(
      ({ draft }) => draft!.inputs.parties,
    );
    expect(december).toEqual({
      legalEntity: {
        id: legalEntityId,
        country: "BG",
        region: null,
        workedHolidays: ["2026-12-31"],
      },
      payrollProvider: { id: payrollProviderId, country: "BG", region: null },
    });
    expect(january).toEqual({
      legalEntity: {
        id: legalEntityId,
        country: "BG",
        region: null,
        workedHolidays: ["2027-01-27"],
      },
      payrollProvider: { id: payrollProviderId, country: "BG", region: null },
    });
  });
});

describe("generateSchedules, with a Payroll provider's Closures and Worked Holidays", () => {
  it("lands its Milestones off its Closures and on the Holidays it works, copying those in each Schedule's span", async () => {
    const { legalEntityId, payGroupId, payrollProviderId } =
      await addSchedulablePayGroup(owner, data, "HR");
    await holdCountryYears(owner, "HR", {
      2026: {},
      2027: { "Audit Day": "2027-01-27" },
    });
    const payrollProvider = {
      party: "payrollProvider",
      id: payrollProviderId,
    } as const;
    // December's Funding, January's on a Holiday, and a day in neither span.
    await data.addClosure(payrollProvider, {
      date: "2026-12-29",
      name: "Year end",
    });
    await data.addWorkedHoliday(payrollProvider, "2027-01-27");
    await data.addWorkedHoliday(payrollProvider, "2027-03-05");

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });

    const drafts = await data.listDrafts(payGroupId);
    expect(drafts.map(({ dates }) => dates)).toEqual([
      [
        { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-28" },
        { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
      ],
      [
        { milestone: "Funding", gapAlone: "2027-01-27", landed: "2027-01-27" },
        { milestone: "Pay date", gapAlone: "2027-01-31", landed: "2027-01-29" },
      ],
    ]);
    const [december, january] = (await data.listSchedules(payGroupId)).map(
      ({ draft }) => draft!.inputs.parties,
    );
    expect(december).toEqual({
      legalEntity: { id: legalEntityId, country: "HR", region: null },
      payrollProvider: {
        id: payrollProviderId,
        country: "HR",
        region: null,
        closures: [{ date: "2026-12-29", name: "Year end" }],
      },
    });
    expect(january).toEqual({
      legalEntity: { id: legalEntityId, country: "HR", region: null },
      payrollProvider: {
        id: payrollProviderId,
        country: "HR",
        region: null,
        workedHolidays: ["2027-01-27"],
      },
    });
  });
});

describe("generateSchedules, with an Account's Closures and Worked Holidays", () => {
  it("moves a Milestone the Account keeps off its Closures and onto Holidays it works, copying them in each Schedule's span", async () => {
    const { legalEntityId, payGroupId, accountId } = await addAccountPayGroup(
      owner,
      data,
      "RS",
    );
    await holdCountryYears(owner, "RS", {
      2026: {},
      2027: { "Audit Day": "2027-01-27" },
    });
    // December's Funding closed, January's worked, and days in neither
    // span, all as the Account's Event carries them.
    await receiveAccount(db, {
      id: accountId,
      country: "RS",
      version: 2,
      closures: [
        { date: "2026-12-29", name: "Stocktake" },
        { date: "2027-03-05", name: null },
      ],
      workedHolidays: [{ date: "2027-01-27" }, { date: "2027-05-03" }],
    });

    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });

    const drafts = await data.listDrafts(payGroupId);
    expect(drafts.map(({ dates }) => dates)).toEqual([
      [
        { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-28" },
        { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
      ],
      [
        { milestone: "Funding", gapAlone: "2027-01-27", landed: "2027-01-27" },
        { milestone: "Pay date", gapAlone: "2027-01-31", landed: "2027-01-29" },
      ],
    ]);
    const [december, january] = (await data.listSchedules(payGroupId)).map(
      ({ draft }) => draft!.inputs.parties,
    );
    const legalEntity = { id: legalEntityId, country: "RS", region: null };
    expect(december).toEqual({
      legalEntity,
      account: {
        id: accountId,
        country: "RS",
        region: null,
        closures: [{ date: "2026-12-29", name: "Stocktake" }],
      },
    });
    expect(january).toEqual({
      legalEntity,
      account: {
        id: accountId,
        country: "RS",
        region: null,
        workedHolidays: ["2027-01-27"],
      },
    });
  });
});

describe("generateSchedules, for a Supplementary cycle", () => {
  /** Funding and the Pay date of Oct – Dec 2026 and Jan – Mar 2027. */
  const quarters = {
    "2026-10-01": [
      { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-29" },
      { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
    ],
    "2027-01-01": [
      { milestone: "Funding", gapAlone: "2027-03-29", landed: "2027-03-29" },
      { milestone: "Pay date", gapAlone: "2027-03-31", landed: "2027-03-31" },
    ],
  };

  /** Each of the Cycle's Drafts' dates, by its period's first day. */
  async function draftsOf(cycle: CycleKey) {
    return Object.fromEntries(
      (await data.listCycleSchedules(cycle)).flatMap(({ first, draft }) =>
        draft ? [[first, draft.dates]] : [],
      ),
    );
  }

  it("drafts the cycle's own periods, by its own pattern and Milestone set, beside the Regular cycle's", async () => {
    const added = await addSchedulablePayGroup(owner, data, "PL");
    await holdCountryYears(owner, "PL", { 2026: {}, 2027: {} });
    const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added);
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    const generated = await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });

    expect(generated).toEqual({
      ok: true,
      value: expect.objectContaining({
        payGroupId: added.payGroupId,
        supplementaryCycleId: cycleId,
        from: "2026-10-01",
        to: "2027-01-01",
        outcomes: [
          { first: "2026-10-01", kind: "drafted" },
          { first: "2027-01-01", kind: "drafted" },
        ],
      }),
    });
    expect(await draftsOf(cycle)).toEqual(quarters);
    // The Regular cycle's Draft of December stands, as it was.
    expect(await landed(added.payGroupId)).toEqual({
      "2026-12-01": ["2026-12-29", "2026-12-31"],
    });
  });

  it("keeps a cycle's matching Drafts, apart from the Regular cycle's", async () => {
    const added = await addSchedulablePayGroup(owner, data, "CZ");
    await holdCountryYears(owner, "CZ", { 2026: {}, 2027: {} });
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    const range = { from: "2026-10-01", to: "2026-10-01" };
    await data.generateSchedules(cycle, range);

    expect(outcomesOf(await data.generateSchedules(cycle, range))).toEqual([
      { first: "2026-10-01", kind: "kept" },
    ]);
    expect(await landed(added.payGroupId)).toEqual({});
  });

  it("records each Draft's Changes as `<payGroupId>/<cycleId>/<first>`, which the Pay group's Changes find beside the Regular cycle's", async () => {
    const added = await addSchedulablePayGroup(owner, data, "SK");
    await holdCountryYears(owner, "SK", { 2026: {}, 2027: {} });
    const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added);
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2026-10-01",
    });

    const { changes } = await readHistory(db, {
      record: "schedule",
      id: `${added.payGroupId}/${cycleId}/2026-10-01`,
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "generated",
        after: { dates: quarters["2026-10-01"] },
      }),
    ]);
    const listed = await data.listScheduleChanges(added.payGroupId);
    expect(listed.changes.map(({ recordId }) => recordId).sort()).toEqual([
      `${added.payGroupId}/${cycleId}/2026-10-01`,
      `${added.payGroupId}/2026-12-01`,
    ]);
  });

  it("offers the periods from the one containing today, by the cycle's own Pay frequency", async () => {
    const added = await addSchedulablePayGroup(owner, data, "HU");
    await holdCountryYears(owner, "HU", { 2026: {} });
    const { cycle } = await addSupplementaryCycle(owner, data, added);

    // Today is in Oct – Dec 2026, not December's Regular period.
    expect(
      await data.generateSchedules(cycle, {
        from: "2026-12-01",
        to: "2026-12-01",
      }),
    ).toEqual({ ok: false, failure: "outOfRange" });
    // Without 2027's Holidays, 2027's quarters can't be made now.
    expect(await data.unmadePeriods(cycle)).toEqual(
      ["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01"].map((first) => ({
        first,
        reasons: [{ kind: "missing-country-year", country: "HU", year: 2027 }],
      })),
    );
  });

  it("leaves the Pay group's Pay frequency and Period start to its Regular cycle's Schedules (ADR 0060)", async () => {
    const added = await addSchedulablePayGroup(owner, data, "SI");
    await holdCountryYears(owner, "SI", { 2026: {}, 2027: {} });
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    await owner
      .updateTable("schedules")
      .set({
        state: "live",
        number: 1,
        approvedAt: new Date(),
        approvedBy: alice,
      })
      .where("supplementaryCycleId", "=", cycle.supplementaryCycleId)
      .where("periodFirstDay", "=", "2026-10-01")
      .execute();

    expect(await data.findPayGroupStructure(added.payGroupId)).toEqual({
      fixed: false,
      drafts: 0,
    });
  });

  it("refuses an unknown cycle, another Pay group's, and an Archived one", async () => {
    const added = await addSchedulablePayGroup(owner, data, "RO");
    const other = await addSchedulablePayGroup(owner, data, "RO");
    await holdCountryYears(owner, "RO", { 2026: {}, 2027: {} });
    const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added);
    const range = { from: "2026-10-01", to: "2026-10-01" };

    for (const unknown of [
      { ...cycle, supplementaryCycleId: newId() },
      { ...cycle, payGroupId: other.payGroupId },
    ]) {
      expect(await data.generateSchedules(unknown, range)).toEqual({
        ok: false,
        failure: "notFound",
      });
    }
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", cycleId)
      .execute();
    expect(await data.generateSchedules(cycle, range)).toEqual({
      ok: false,
      failure: "supplementaryCycleArchived",
    });
  });
});
