// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import {
  offCycleKeyOf,
  scheduleRecordIdOf,
} from "../lib/schedules/schedule-keys.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { OffCycleInput } from "./off-cycles.server.ts";

// The cases add Legal Entities with Off-cycles and generate their
// Schedules, so they get their own database. Each uses a Country of its
// own, with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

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
      id: scheduleRecordIdOf({ offCycle: offCycleKeyOf(payGroupId, offCycle.id) }),
    });
    expect(schedule.changes).toEqual([
      expect.objectContaining({ kind: "generated", by: alice }),
    ]);
    expect(`${payGroupId}/${offCycle.id}`).toBe(
      scheduleRecordIdOf({ offCycle: offCycleKeyOf(payGroupId, offCycle.id) }),
    );
    // Both on the Pay group's Changes tab.
    const tab = await data.listScheduleChanges(payGroupId);
    expect(tab.changes.map(({ record, kind }) => `${record} ${kind}`)).toEqual(
      ["schedule generated", "off-cycle added"],
    );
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
        milestoneSet: expect.objectContaining({ name: "Off-cycle (Internal)" }),
      }),
    ]);
    expect(added.value.generation.outcome).toEqual({ kind: "drafted" });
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

    expect(await data.addOffCycle(payGroupId, retention(offCycleSetId))).toEqual(
      { ok: false, failure: "payGroupArchived" },
    );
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
    const offCycle = await data.addOffCycle(payGroupId, retention(offCycleSetId));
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
