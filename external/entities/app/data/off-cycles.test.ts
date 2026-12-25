// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import {
  offCycleKeyOf,
  offCycleScheduleKeyOf,
  regularCycleOf,
  scheduleRecordIdOf,
} from "../lib/schedules/schedule-keys.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
  listedDrafts,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { OffCycleInput } from "./off-cycles.server.ts";
import { generateOffCycleIn } from "./schedule-generation.server.ts";

// The cases add Legal Entities with Off-cycles and generate their
// Schedules, so they get their own database. Each uses a Country of its
// own, with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bus = memoryPublisher<EntitiesEvent>();
const data = createEntitiesData(db, alice, bus);

/** Today: Friday 11 December 2026. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * A Pay group in `country`, as `addSchedulablePayGroup` adds one, and an
 * Off-cycle milestone set of its kind: Funding, then the Pay date.
 */
async function withOffCycleSet(country: Country) {
  const added = await addSchedulablePayGroup(owner, data, country);
  const offCycleSetId = await addMilestoneSet(owner, {
    name: `Off-cycle set ${newId()}`,
    frequency: null,
    milestones: [funding, payDateMilestone],
  });
  return { ...added, offCycleSetId };
}

/** A retention payment, picked for Saturday 16 January 2027. */
const retention = (milestoneSetId: string | null): OffCycleInput => ({
  name: "Retention payment",
  payDate: "2027-01-16",
  milestoneSetId,
});

describe("addOffCycle", () => {
  it("saves the Off-cycle and generates its Draft in one action, its Pay date moved to the working day before", async () => {
    const { payGroupId, offCycleSetId } = await withOffCycleSet("MC");
    await holdCountryYears(owner, "MC", { 2026: {}, 2027: {} });

    const added = await data.addOffCycle(payGroupId, retention(offCycleSetId));

    if (!added.ok) throw new Error(added.failure);
    const { offCycle, generation } = added.value;
    expect(offCycle).toMatchObject({
      payGroupId,
      name: "Retention payment",
      payDate: "2027-01-16",
      milestoneSetId: offCycleSetId,
      archived: false,
    });
    expect(generation).toMatchObject({
      offCycleId: offCycle.id,
      madeBy: alice,
      outcome: { kind: "drafted" },
    });
    const key = offCycleKeyOf(payGroupId, offCycle.id);
    const { draft, versions } = await data.listOffCycleSchedules(key);
    expect(versions).toEqual([]);
    expect(draft).toMatchObject({
      outOfDate: false,
      dates: [
        { milestone: "Funding", gapAlone: "2027-01-13", landed: "2027-01-13" },
        { milestone: "Pay date", gapAlone: "2027-01-16", landed: "2027-01-15" },
      ],
      inputs: { payDate: "2027-01-16" },
    });
  });

  it("records the Off-cycle's Added Change and its Schedule's generated one", async () => {
    const { payGroupId, offCycleSetId } = await withOffCycleSet("SM");
    await holdCountryYears(owner, "SM", { 2026: {}, 2027: {} });

    const added = await data.addOffCycle(payGroupId, retention(offCycleSetId));
    if (!added.ok) throw new Error(added.failure);
    const { offCycle } = added.value;

    const own = await readHistory(db, { record: "off-cycle", id: offCycle.id });
    expect(own.changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: alice,
        after: expect.objectContaining({
          payGroupId,
          name: "Retention payment",
          payDate: "2027-01-16",
          archived: false,
        }),
      }),
    ]);
    const schedule = await readHistory(db, {
      record: "schedule",
      id: scheduleRecordIdOf(
        offCycleScheduleKeyOf(offCycleKeyOf(payGroupId, offCycle.id)),
      ),
    });
    expect(schedule.changes).toEqual([
      expect.objectContaining({ kind: "generated", by: alice }),
    ]);
    expect(`${payGroupId}/${offCycle.id}`).toBe(
      scheduleRecordIdOf(
        offCycleScheduleKeyOf(offCycleKeyOf(payGroupId, offCycle.id)),
      ),
    );
    // Both on the Pay group's Changes tab.
    const tab = await data.listScheduleChanges(payGroupId);
    expect(tab.changes.map(({ record, kind }) => `${record} ${kind}`)).toEqual([
      "schedule generated",
      "off-cycle added",
    ]);
  });

  it("saves the Off-cycle with no Draft when a Country-year is missing, saying why", async () => {
    const { payGroupId, offCycleSetId } = await withOffCycleSet("AD");
    await holdCountryYears(owner, "AD", { 2026: {} });

    const added = await data.addOffCycle(payGroupId, retention(offCycleSetId));

    if (!added.ok) throw new Error(added.failure);
    expect(added.value.generation.outcome).toEqual({
      kind: "skipped",
      reasons: [{ kind: "missing-country-year", country: "AD", year: 2027 }],
    });
    expect(await data.listPayGroupOffCycles(payGroupId)).toEqual([
      expect.objectContaining({ name: "Retention payment" }),
    ]);
    expect(
      await data.listOffCycleSchedules(
        offCycleKeyOf(payGroupId, added.value.offCycle.id),
      ),
    ).toEqual({ draft: undefined, versions: [] });
  });

  it("follows the Off-cycle pool's default of the Pay group's kind when it names no set", async () => {
    const { payGroupId } = await withOffCycleSet("BA");
    await holdCountryYears(owner, "BA", { 2026: {}, 2027: {} });

    const added = await data.addOffCycle(payGroupId, retention(null));

    if (!added.ok) throw new Error(added.failure);
    expect(await data.listPayGroupOffCycles(payGroupId)).toEqual([
      expect.objectContaining({
        milestoneSetId: null,
        milestoneSet: expect.objectContaining({ name: "Off-cycle (internal)" }),
      }),
    ]);
    expect(added.value.generation.outcome).toEqual({ kind: "drafted" });
  });

  it("renames one whose picked Pay date has passed, keeping that date, but refuses re-dating it to another past day", async () => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("SK");
    vi.setSystemTime(new Date("2027-01-20T12:00:00Z"));

    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        name: "Retention bonus",
      }),
    ).toMatchObject({
      ok: true,
      value: { name: "Retention bonus", payDate: "2027-01-16" },
    });
    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        payDate: "2027-01-18",
      }),
    ).toEqual({ ok: false, failure: "payDateOutOfRange" });
  });

  it.each([
    ["yesterday", "2026-12-10"],
    ["after the end of next year", "2028-01-01"],
  ])("refuses a Pay date picked for %s", async (_, payDate) => {
    const { payGroupId, offCycleSetId } = await withOffCycleSet("MD");

    expect(
      await data.addOffCycle(payGroupId, {
        ...retention(offCycleSetId),
        payDate,
      }),
    ).toEqual({ ok: false, failure: "payDateOutOfRange" });
    expect(await data.listPayGroupOffCycles(payGroupId)).toEqual([]);
  });

  it("takes today and the last day of next year", async () => {
    const { payGroupId, offCycleSetId } = await withOffCycleSet("MD");
    await holdCountryYears(owner, "MD", { 2026: {}, 2027: {} });

    for (const [name, payDate] of [
      ["Today", "2026-12-11"],
      ["Year end", "2027-12-31"],
    ]) {
      const added = await data.addOffCycle(payGroupId, {
        name: name!,
        payDate: payDate!,
        milestoneSetId: offCycleSetId,
      });
      expect(added.ok).toBe(true);
    }
  });

  it("refuses a Milestone set with a Pay frequency, of another kind, or Archived", async () => {
    const { payGroupId, milestoneSetId } = await withOffCycleSet("GE");
    const external = await addMilestoneSet(owner, {
      name: `External off-cycle ${newId()}`,
      frequency: null,
      kind: "external",
    });
    const archived = await addMilestoneSet(owner, {
      name: `Archived off-cycle ${newId()}`,
      frequency: null,
      archived: true,
    });

    for (const [set, failure] of [
      [milestoneSetId, "milestoneSetOtherFrequency"],
      [external, "milestoneSetOtherKind"],
      [archived, "milestoneSetArchived"],
    ] as const) {
      expect(await data.addOffCycle(payGroupId, retention(set))).toEqual({
        ok: false,
        failure,
      });
    }
  });

  it("refuses while the Pay group is Archived", async () => {
    const { legalEntityId, payGroupId, offCycleSetId } =
      await withOffCycleSet("GE");
    const second = await data.addPayGroup(legalEntityId, {
      name: "Second",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      payrollProviderId: null,
      milestoneSetId: null,
    });
    if (!second.ok) throw new Error(second.failure);
    await data.archivePayGroup(legalEntityId, payGroupId);

    expect(
      await data.addOffCycle(payGroupId, retention(offCycleSetId)),
    ).toEqual({ ok: false, failure: "payGroupArchived" });
  });
});

describe("an Off-cycle's name", () => {
  it("is refused when another Off-cycle of the Pay group has it, ignoring case, Archived ones included", async () => {
    const { payGroupId, offCycleSetId } = await withOffCycleSet("AM");
    await holdCountryYears(owner, "AM", { 2026: {}, 2027: {} });
    const first = await data.addOffCycle(payGroupId, retention(offCycleSetId));
    if (!first.ok) throw new Error(first.failure);
    await owner
      .updateTable("offCycles")
      .set({ archived: true })
      .where("id", "=", first.value.offCycle.id)
      .execute();

    expect(
      await data.addOffCycle(payGroupId, {
        ...retention(offCycleSetId),
        name: "RETENTION PAYMENT",
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Retention payment", archived: true },
    });
  });

  it("is refused when one of the Pay group's Supplementary cycles has it, and the other way round", async () => {
    const added = await withOffCycleSet("AM");
    const { payGroupId, legalEntityId, offCycleSetId } = added;
    await holdCountryYears(owner, "AM", { 2026: {}, 2027: {} });
    await addSupplementaryCycle(owner, data, added, { name: "Bonus" });
    const offCycle = await data.addOffCycle(
      payGroupId,
      retention(offCycleSetId),
    );
    if (!offCycle.ok) throw new Error(offCycle.failure);

    expect(
      await data.addOffCycle(payGroupId, {
        ...retention(offCycleSetId),
        name: "bonus",
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Bonus", archived: false },
    });
    expect(
      await data.addSupplementaryCycle(legalEntityId, payGroupId, {
        name: "Retention PAYMENT",
        frequency: "monthly",
        periodStart: null,
        rule: { kind: "last-day" },
        milestoneSetId: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Retention payment", archived: false },
    });
  });

  it("is taken by the first of two saves at once, in either table, the second refused", async () => {
    const added = await withOffCycleSet("AZ");
    const { payGroupId, legalEntityId, offCycleSetId } = added;
    await holdCountryYears(owner, "AZ", { 2026: {}, 2027: {} });

    const twoOffCycles = await Promise.all([
      data.addOffCycle(payGroupId, retention(offCycleSetId)),
      data.addOffCycle(payGroupId, retention(offCycleSetId)),
    ]);
    expect(twoOffCycles.filter(({ ok }) => ok)).toHaveLength(1);
    expect(twoOffCycles.find(({ ok }) => !ok)).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Retention payment", archived: false },
    });

    const acrossTables = await Promise.all([
      data.addOffCycle(payGroupId, {
        ...retention(offCycleSetId),
        name: "Correction",
      }),
      data.addSupplementaryCycle(legalEntityId, payGroupId, {
        name: "Correction",
        frequency: "monthly",
        periodStart: null,
        rule: { kind: "last-day" },
        milestoneSetId: null,
      }),
    ]);
    expect(acrossTables.filter(({ ok }) => ok)).toHaveLength(1);
    expect(acrossTables.find(({ ok }) => !ok)).toMatchObject({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Correction" },
    });
  });
});

describe("approving an Off-cycle's Draft", () => {
  /**
   * A Pay group in `country` with an Off-cycle picked for `payDate`, its
   * Draft generated, and the Regular cycle's December Draft.
   */
  async function withDrafts(country: Country, payDate = "2027-01-16") {
    const added = await withOffCycleSet(country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });
    const offCycle = await data.addOffCycle(added.payGroupId, {
      ...retention(added.offCycleSetId),
      payDate,
    });
    if (!offCycle.ok) throw new Error(offCycle.failure);
    const key = offCycleKeyOf(added.payGroupId, offCycle.value.offCycle.id);
    const [december] = await data.listCycleSchedules(
      regularCycleOf(added.payGroupId),
    );
    const { draft } = await data.listOffCycleSchedules(key);
    return {
      ...added,
      key,
      ids: { regular: december!.draft!.id, offCycle: draft!.id },
    };
  }

  /** Re-dates the Off-cycle `key` to `payDate`, as its owner. */
  async function redate(
    key: ReturnType<typeof offCycleKeyOf>,
    payDate: string,
  ) {
    await owner
      .updateTable("offCycles")
      .set({ payDate })
      .where("id", "=", key.offCycleId)
      .execute();
  }

  it("approves it with a Regular Draft, together, each its own version 1", async () => {
    const { payGroupId, key, ids } = await withDrafts("KZ");

    const approved = await data.approveSchedules(payGroupId, [
      ids.regular,
      ids.offCycle,
    ]);

    expect(approved).toEqual({
      ok: true,
      value: [
        { first: "2026-12-01", number: 1 },
        { first: undefined, number: 1 },
      ],
    });
    const { draft, versions } = await data.listOffCycleSchedules(key);
    expect(draft).toBeUndefined();
    expect(versions).toMatchObject([{ number: 1, state: "live" }]);
    const { changes } = await readHistory(db, {
      record: "schedule",
      id: scheduleRecordIdOf(offCycleScheduleKeyOf(key)),
    });
    expect(changes[0]).toMatchObject({ kind: "approved", by: alice });
  });

  it("announces its approvals, each a version on from the last, with no Pay period and its Pay date as it landed", async () => {
    const { payGroupId, key, ids } = await withDrafts("AL");
    await data.approveSchedules(payGroupId, [ids.offCycle]);
    await redate(key, "2027-02-10");
    await db
      .transaction()
      .execute((trx) => generateOffCycleIn(trx, alice, key));
    const { draft } = await data.listOffCycleSchedules(key);

    await data.approveSchedules(payGroupId, [draft!.id]);

    const announced = bus.published.flatMap(({ detailType, detail }) =>
      detailType === "Schedule approved" &&
      "schedule" in detail &&
      detail.schedule.offCycleId === key.offCycleId
        ? [detail.schedule]
        : [],
    );
    expect(announced).toMatchObject([
      {
        id: ids.offCycle,
        payGroupId,
        supplementaryCycleId: null,
        offCycleId: key.offCycleId,
        periodFirstDay: null,
        periodLastDay: null,
        // Saturday the 16th lands on Friday the 15th.
        payDate: "2027-01-15",
        number: 1,
        supersededScheduleId: null,
      },
      {
        id: draft!.id,
        payDate: "2027-02-10",
        number: 2,
        supersededScheduleId: ids.offCycle,
      },
    ]);
  });

  it("approves over its Live Schedule as the next version, which may have another Pay date", async () => {
    const { payGroupId, key, ids } = await withDrafts("UZ");
    await data.approveSchedules(payGroupId, [ids.offCycle]);
    await redate(key, "2027-02-10");
    await db
      .transaction()
      .execute((trx) => generateOffCycleIn(trx, alice, key));
    const { draft } = await data.listOffCycleSchedules(key);

    expect(await data.approveSchedules(payGroupId, [draft!.id])).toMatchObject({
      ok: true,
      value: [{ number: 2 }],
    });
    const { versions } = await data.listOffCycleSchedules(key);
    expect(
      versions.map(({ number, state, dates }) => ({
        number,
        state,
        payDate: dates.at(-1)!.landed,
      })),
    ).toEqual([
      { number: 2, state: "live", payDate: "2027-02-10" },
      { number: 1, state: "superseded", payDate: "2027-01-15" },
    ]);
  });

  it("refuses all of them once the Off-cycle's moved Pay date is before today, but not its Milestones", async () => {
    // Picked Monday 14 December: Funding lands Friday 11.
    const { payGroupId, ids } = await withDrafts("KG", "2026-12-14");

    vi.setSystemTime(new Date("2026-12-15T00:00:00Z"));
    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.offCycle]),
    ).toEqual({ ok: false, failure: "payDatePast" });

    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.offCycle]),
    ).toMatchObject({ ok: true });
  });

  it("refuses a Draft of an Archived Off-cycle", async () => {
    const { payGroupId, key, ids } = await withDrafts("MN");
    await owner
      .updateTable("offCycles")
      .set({ archived: true })
      .where("id", "=", key.offCycleId)
      .execute();

    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.offCycle]),
    ).toEqual({ ok: false, failure: "offCycleArchived" });
  });

  it("refuses a Draft Out of date since its Off-cycle was re-dated, naming it", async () => {
    const { payGroupId, key, ids } = await withDrafts("MN");
    await redate(key, "2027-02-10");

    expect((await data.listOffCycleSchedules(key)).draft?.outOfDate).toBe(true);
    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.offCycle]),
    ).toEqual({
      ok: false,
      failure: "outOfDate",
      outOfDate: [{ kind: "off-cycle", offCycle: key }],
    });
  });

  it("discards it and keeps the Off-cycle", async () => {
    const { payGroupId, key, ids } = await withDrafts("AZ");

    expect(await data.discardSchedules(payGroupId, [ids.offCycle])).toEqual({
      ok: true,
      value: [{ first: undefined }],
    });
    expect(await data.listOffCycleSchedules(key)).toEqual({
      draft: undefined,
      versions: [],
    });
    expect(await data.listPayGroupOffCycles(payGroupId)).toHaveLength(1);
  });
});

describe("Archiving an Off-cycle's Pay group", () => {
  it("discards its Draft with the Regular cycle's, counting it as one more cycle, and leaves it open", async () => {
    const added = await withOffCycleSet("GE");
    const { legalEntityId, payGroupId, offCycleSetId } = added;
    await holdCountryYears(owner, "GE", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    const offCycle = await data.addOffCycle(
      payGroupId,
      retention(offCycleSetId),
    );
    if (!offCycle.ok) throw new Error(offCycle.failure);
    const key = offCycleKeyOf(payGroupId, offCycle.value.offCycle.id);
    expect(await data.countDrafts(legalEntityId)).toEqual({
      [payGroupId]: { drafts: 3, cycles: 2 },
    });
    const second = await data.addPayGroup(legalEntityId, {
      name: "Second",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      payrollProviderId: null,
      milestoneSetId: null,
    });
    if (!second.ok) throw new Error(second.failure);

    await data.archivePayGroup(legalEntityId, payGroupId);

    expect((await data.listOffCycleSchedules(key)).draft).toBeUndefined();
    const { changes } = await readHistory(db, {
      record: "schedule",
      id: scheduleRecordIdOf(offCycleScheduleKeyOf(key)),
    });
    expect(changes[0]).toMatchObject({
      kind: "discarded",
      reason: "Pay group archived",
    });
    expect(await data.listPayGroupOffCycles(payGroupId)).toEqual([
      expect.objectContaining({ archived: false }),
    ]);
  });
});

/**
 * A Pay group in `country` with the Off-cycle "Retention payment", picked
 * for Saturday 16 January 2027, its Draft generated.
 */
async function withOffCycle(country: Country) {
  const added = await withOffCycleSet(country);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  const offCycle = await data.addOffCycle(
    added.payGroupId,
    retention(added.offCycleSetId),
  );
  if (!offCycle.ok) throw new Error(offCycle.failure);
  const { id } = offCycle.value.offCycle;
  return { ...added, offCycleId: id, key: offCycleKeyOf(added.payGroupId, id) };
}

describe("editOffCycle", () => {
  it("saves its name, picked date and Milestone set, making its Draft Out of date without generating, and records an edited Change", async () => {
    const { payGroupId, offCycleId, key } = await withOffCycle("LI");
    const { draft: before } = await data.listOffCycleSchedules(key);

    const edited = await data.editOffCycle(payGroupId, offCycleId, {
      name: "Retention bonus",
      payDate: "2027-02-10",
      milestoneSetId: null,
    });

    expect(edited).toEqual({
      ok: true,
      value: expect.objectContaining({
        name: "Retention bonus",
        payDate: "2027-02-10",
        milestoneSetId: null,
      }),
    });
    const { draft } = await data.listOffCycleSchedules(key);
    expect(draft).toMatchObject({ id: before!.id, outOfDate: true });
    const { changes } = await readHistory(db, {
      record: "off-cycle",
      id: offCycleId,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: alice,
      before: expect.objectContaining({
        name: "Retention payment",
        payDate: "2027-01-16",
      }),
      after: expect.objectContaining({
        name: "Retention bonus",
        payDate: "2027-02-10",
        milestoneSet: "Default",
      }),
    });
  });

  it("edits one with a Live Schedule", async () => {
    const { payGroupId, offCycleId, key } = await withOffCycle("MT");
    const { draft } = await data.listOffCycleSchedules(key);
    await data.approveSchedules(payGroupId, [draft!.id]);

    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(null),
        payDate: "2027-02-10",
      }),
    ).toMatchObject({ ok: true });
  });

  it("writes nothing for a save that changes nothing", async () => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("SM");

    await data.editOffCycle(payGroupId, offCycleId, retention(offCycleSetId));

    const { changes } = await readHistory(db, {
      record: "off-cycle",
      id: offCycleId,
    });
    expect(changes.map(({ kind }) => kind)).toEqual(["added"]);
  });

  it("renames one whose picked Pay date has passed, keeping that date, but refuses re-dating it to another past day", async () => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("SK");
    vi.setSystemTime(new Date("2027-01-20T12:00:00Z"));

    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        name: "Retention bonus",
      }),
    ).toMatchObject({
      ok: true,
      value: { name: "Retention bonus", payDate: "2027-01-16" },
    });
    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        payDate: "2027-01-18",
      }),
    ).toEqual({ ok: false, failure: "payDateOutOfRange" });
  });

  it.each([
    ["yesterday", "2026-12-10"],
    ["after the end of next year", "2028-01-01"],
  ])("refuses a Pay date picked for %s", async (_, payDate) => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("MD");

    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        payDate,
      }),
    ).toEqual({ ok: false, failure: "payDateOutOfRange" });
  });

  it("refuses a name another of the Pay group's cycles or Off-cycles has, but not its own in another case", async () => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("AM");
    await data.addOffCycle(payGroupId, {
      ...retention(offCycleSetId),
      name: "Signing bonus",
    });

    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        name: "signing BONUS",
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Signing bonus", archived: false },
    });
    expect(
      await data.editOffCycle(payGroupId, offCycleId, {
        ...retention(offCycleSetId),
        name: "RETENTION payment",
      }),
    ).toMatchObject({ ok: true });
  });

  it("refuses a Milestone set with a Pay frequency", async () => {
    const { payGroupId, offCycleId, milestoneSetId } = await withOffCycle("GE");

    expect(
      await data.editOffCycle(
        payGroupId,
        offCycleId,
        retention(milestoneSetId),
      ),
    ).toEqual({ ok: false, failure: "milestoneSetOtherFrequency" });
  });

  it("refuses an Archived Off-cycle, and another Pay group's", async () => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("KZ");
    const other = await withOffCycle("UZ");

    expect(
      await data.editOffCycle(
        payGroupId,
        other.offCycleId,
        retention(offCycleSetId),
      ),
    ).toEqual({ ok: false, failure: "notFound" });
    await data.archiveOffCycle(payGroupId, offCycleId);
    expect(
      await data.editOffCycle(payGroupId, offCycleId, retention(null)),
    ).toEqual({ ok: false, failure: "offCycleArchived" });
  });
});

describe("the Schedules list's Drafts, of an Off-cycle", () => {
  it("leave one out once its Pay date, as moved, is past, until it's re-dated", async () => {
    const { payGroupId, offCycleId, offCycleSetId, legalEntityId } =
      await withOffCycle("SM");

    // Picked for Saturday the 16th, moved to Friday the 15th.
    vi.setSystemTime(new Date("2027-01-15T23:00:00Z"));
    expect(await listedDrafts(owner, data, legalEntityId)).toEqual({
      drafts: 1,
      outOfDate: 0,
    });
    vi.setSystemTime(new Date("2027-01-16T00:00:00Z"));
    expect(await listedDrafts(owner, data, legalEntityId)).toEqual({
      drafts: 0,
      outOfDate: 0,
    });

    // Out of date for another reason, it would only land on the 15th again.
    await data.editOffCycle(payGroupId, offCycleId, {
      ...retention(null),
    });
    expect(await listedDrafts(owner, data, legalEntityId)).toEqual({
      drafts: 0,
      outOfDate: 0,
    });

    // Re-dated, it waits to be generated again.
    await data.editOffCycle(payGroupId, offCycleId, {
      ...retention(offCycleSetId),
      payDate: "2027-02-10",
    });
    expect(await listedDrafts(owner, data, legalEntityId)).toEqual({
      drafts: 1,
      outOfDate: 1,
    });
  });
});

describe("generateOffCycleAgain", () => {
  it("keeps an unchanged Draft, moving it to the new Generation", async () => {
    const { payGroupId, offCycleId, key } = await withOffCycle("LI");
    const { draft: before } = await data.listOffCycleSchedules(key);

    const again = await data.generateOffCycleAgain(payGroupId, offCycleId);

    expect(again).toMatchObject({
      ok: true,
      value: { outcome: { kind: "kept" } },
    });
    expect((await data.listOffCycleSchedules(key)).draft?.id).toBe(before!.id);
  });

  it("replaces an Out of date Draft with one for its new Pay date", async () => {
    const { payGroupId, offCycleId, offCycleSetId, key } =
      await withOffCycle("MT");
    await data.editOffCycle(payGroupId, offCycleId, {
      ...retention(offCycleSetId),
      payDate: "2027-02-10",
    });

    expect(
      await data.generateOffCycleAgain(payGroupId, offCycleId),
    ).toMatchObject({ ok: true, value: { outcome: { kind: "drafted" } } });
    const { draft } = await data.listOffCycleSchedules(key);
    expect(draft).toMatchObject({ outOfDate: false });
    expect(draft!.dates.at(-1)!.landed).toBe("2027-02-10");
  });

  it("is refused while its picked Pay date is past, until it's re-dated", async () => {
    const { payGroupId, offCycleId, offCycleSetId } = await withOffCycle("SM");

    vi.setSystemTime(new Date("2027-01-17T00:00:00Z"));
    expect(await data.generateOffCycleAgain(payGroupId, offCycleId)).toEqual({
      ok: false,
      failure: "payDatePast",
    });
    await data.editOffCycle(payGroupId, offCycleId, {
      ...retention(offCycleSetId),
      payDate: "2027-02-10",
    });
    expect(
      await data.generateOffCycleAgain(payGroupId, offCycleId),
    ).toMatchObject({ ok: true });
  });

  it("is refused for an Archived Off-cycle", async () => {
    const { payGroupId, offCycleId } = await withOffCycle("AD");
    await data.archiveOffCycle(payGroupId, offCycleId);

    expect(await data.generateOffCycleAgain(payGroupId, offCycleId)).toEqual({
      ok: false,
      failure: "offCycleArchived",
    });
  });
});

describe("archiveOffCycle and restoreOffCycle", () => {
  it('Archives it, discarding its Draft as "Off-cycle archived", keeping its Live Schedule Live and its name taken', async () => {
    const { payGroupId, offCycleId, offCycleSetId, key } =
      await withOffCycle("KG");
    const { draft: first } = await data.listOffCycleSchedules(key);
    await data.approveSchedules(payGroupId, [first!.id]);
    await data.editOffCycle(payGroupId, offCycleId, {
      ...retention(offCycleSetId),
      payDate: "2027-02-10",
    });
    await data.generateOffCycleAgain(payGroupId, offCycleId);

    expect(await data.archiveOffCycle(payGroupId, offCycleId)).toMatchObject({
      ok: true,
      value: { archived: true },
    });

    const { draft, versions } = await data.listOffCycleSchedules(key);
    expect(draft).toBeUndefined();
    expect(versions).toMatchObject([{ number: 1, state: "live" }]);
    const schedule = await readHistory(db, {
      record: "schedule",
      id: scheduleRecordIdOf(offCycleScheduleKeyOf(key)),
    });
    expect(schedule.changes[0]).toMatchObject({
      kind: "discarded",
      reason: "Off-cycle archived",
    });
    const own = await readHistory(db, { record: "off-cycle", id: offCycleId });
    expect(own.changes[0]).toMatchObject({
      kind: "archived",
      by: alice,
      after: { archived: true },
    });
    expect(
      await data.addOffCycle(payGroupId, retention(offCycleSetId)),
    ).toMatchObject({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Retention payment", archived: true },
    });
  });

  it("Restores it, bringing no Draft back, with a restored Change", async () => {
    const { payGroupId, offCycleId, key } = await withOffCycle("BA");
    await data.archiveOffCycle(payGroupId, offCycleId);

    expect(await data.restoreOffCycle(payGroupId, offCycleId)).toMatchObject({
      ok: true,
      value: { archived: false },
    });

    expect((await data.listOffCycleSchedules(key)).draft).toBeUndefined();
    const own = await readHistory(db, { record: "off-cycle", id: offCycleId });
    expect(own.changes.map(({ kind }) => kind)).toEqual([
      "restored",
      "archived",
      "added",
    ]);
  });

  it("refuses to Restore it while its Pay group is Archived", async () => {
    const { legalEntityId, payGroupId, offCycleId } = await withOffCycle("GE");
    await data.archiveOffCycle(payGroupId, offCycleId);
    const second = await data.addPayGroup(legalEntityId, {
      name: "Second",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      payrollProviderId: null,
      milestoneSetId: null,
    });
    if (!second.ok) throw new Error(second.failure);
    await data.archivePayGroup(legalEntityId, payGroupId);

    expect(await data.restoreOffCycle(payGroupId, offCycleId)).toEqual({
      ok: false,
      failure: "payGroupArchived",
    });
  });

  it("refuses to Restore it while its Legal Entity is Archived", async () => {
    const { legalEntityId, payGroupId, offCycleId } = await withOffCycle("MN");
    await data.archiveOffCycle(payGroupId, offCycleId);
    await data.archiveLegalEntity(legalEntityId);

    expect(await data.restoreOffCycle(payGroupId, offCycleId)).toEqual({
      ok: false,
      failure: "legalEntityArchived",
    });
  });
});
