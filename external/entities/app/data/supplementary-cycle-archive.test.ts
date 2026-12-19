// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  cycleScheduleKeyOf,
  regularCycleOf,
  scheduleRecordIdOf,
  type CycleKey,
} from "../lib/schedules/schedule-keys.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Legal Entities with Supplementary cycles, generate their
// Schedules, then Archive and Restore them, so they get their own
// database. Each uses a Country of its own, with a small invented
// calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());
const asBob = createEntitiesData(db, bob, memoryPublisher<LegalEntityEvent>());

/** Today: Friday 11 December 2026, in Oct – Dec 2026 and December. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The Cycle's Schedules by period: whether it has a Draft, and its versions' states. */
async function schedulesOf(cycle: CycleKey) {
  return Object.fromEntries(
    (await data.listCycleSchedules(cycle)).map(({ first, draft, versions }) => [
      first,
      { draft: draft !== undefined, versions: versions.map((v) => v.state) },
    ]),
  );
}

/** The History of the Cycle's Schedule for the period starting `first`. */
async function changesOf(cycle: CycleKey, first: string) {
  const { changes } = await readHistory(db, {
    record: "schedule",
    id: scheduleRecordIdOf(cycleScheduleKeyOf(cycle, first)),
  });
  return changes;
}

/**
 * A Legal Entity in `country` with two Monthly Pay groups, the first with
 * a Quarterly Supplementary cycle: Oct – Dec 2026 Live, Jan – Mar 2027 a
 * Draft; and the Regular cycle's Drafts of December and January.
 */
async function withCycle(country: Country) {
  const added = await addSchedulablePayGroup(owner, data, country);
  const second = await data.addPayGroup(added.legalEntityId, {
    ...monthlyPayGroup,
    name: "Second monthly",
    milestoneSetId: added.milestoneSetId,
  });
  if (!second.ok) throw new Error(second.failure);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added);
  await data.generateSchedules(cycle, { from: "2026-10-01", to: "2027-01-01" });
  await owner
    .updateTable("schedules")
    .set({
      state: "live",
      number: 1,
      approvedAt: new Date(),
      approvedBy: alice,
    })
    .where("supplementaryCycleId", "=", cycleId)
    .where("periodFirstDay", "=", "2026-10-01")
    .execute();
  const regular = regularCycleOf(added.payGroupId);
  await data.generateSchedules(regular, {
    from: "2026-12-01",
    to: "2027-01-01",
  });
  return { ...added, cycle, cycleId, regular, secondId: second.value.id };
}

describe("archiveSupplementaryCycle", () => {
  it("Archives the cycle, discarding its Drafts, each with a Change, and keeping its Live Schedules and the Regular cycle's Drafts", async () => {
    const { legalEntityId, payGroupId, cycle, cycleId, regular } =
      await withCycle("HU");

    const archived = await asBob.archiveSupplementaryCycle(
      legalEntityId,
      payGroupId,
      cycleId,
    );

    expect(archived).toMatchObject({
      ok: true,
      value: { id: cycleId, archived: true },
    });
    expect(await schedulesOf(cycle)).toEqual({
      "2026-10-01": { draft: false, versions: ["live"] },
    });
    expect((await changesOf(cycle, "2027-01-01"))[0]).toEqual(
      expect.objectContaining({
        kind: "discarded",
        by: bob,
        reason: "Supplementary cycle archived",
        after: {},
      }),
    );
    expect(await schedulesOf(regular)).toEqual({
      "2026-12-01": { draft: true, versions: [] },
      "2027-01-01": { draft: true, versions: [] },
    });
    const { changes } = await data.listChanges(legalEntityId);
    expect(changes[0]).toMatchObject({
      record: "supplementary-cycle",
      recordId: cycleId,
      kind: "archived",
      by: bob,
      after: { archived: true },
    });
  });

  it("leaves the cycle read-only, its name still taken", async () => {
    const { legalEntityId, payGroupId, cycle, cycleId } = await withCycle("RO");
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);
    const [{ name }] = (await data.listPayGroupCycles(
      payGroupId,
    )) as unknown as [{ name: string }];

    expect(
      await data.generateSchedules(cycle, {
        from: "2027-01-01",
        to: "2027-01-01",
      }),
    ).toEqual({ ok: false, failure: "supplementaryCycleArchived" });
    expect(
      await data.addSupplementaryCycle(legalEntityId, payGroupId, {
        name: name.toUpperCase(),
        frequency: "quarterly",
        periodStart: "2026-01-01",
        rule: { kind: "last-day" },
        milestoneSetId: null,
      }),
    ).toMatchObject({
      ok: false,
      failure: "nameTaken",
      holder: { name, archived: true },
    });
  });

  it("writes nothing for a cycle that's Archived already", async () => {
    const { legalEntityId, payGroupId, cycleId } = await withCycle("BG");
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);

    expect(
      await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId),
    ).toMatchObject({ ok: true, value: { archived: true } });
    const { changes } = await data.listChanges(legalEntityId);
    expect(
      changes.filter(({ recordId }) => recordId === cycleId).map((c) => c.kind),
    ).toEqual(["archived", "added"]);
  });

  it("refuses an unknown cycle, another Pay group's, or another Legal Entity's", async () => {
    const one = await withCycle("GR");
    const two = await addSchedulablePayGroup(owner, data, "GR");

    for (const [legalEntityId, payGroupId, cycleId] of [
      [one.legalEntityId, one.payGroupId, newId()],
      [one.legalEntityId, one.secondId, one.cycleId],
      [two.legalEntityId, one.payGroupId, one.cycleId],
      [one.legalEntityId, one.payGroupId, "nonsense"],
    ] as const) {
      expect(
        await data.archiveSupplementaryCycle(
          legalEntityId,
          payGroupId,
          cycleId,
        ),
      ).toEqual({ ok: false, failure: "notFound" });
    }
  });
});

describe("restoreSupplementaryCycle", () => {
  it("Restores the cycle, bringing no Drafts back, with a Restored Change", async () => {
    const { legalEntityId, payGroupId, cycle, cycleId } = await withCycle("HR");
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);

    const restored = await asBob.restoreSupplementaryCycle(
      legalEntityId,
      payGroupId,
      cycleId,
    );

    expect(restored).toMatchObject({
      ok: true,
      value: { id: cycleId, archived: false },
    });
    expect(await schedulesOf(cycle)).toEqual({
      "2026-10-01": { draft: false, versions: ["live"] },
    });
    const { changes } = await data.listChanges(legalEntityId);
    expect(changes[0]).toMatchObject({
      record: "supplementary-cycle",
      recordId: cycleId,
      kind: "restored",
      by: bob,
      before: { archived: true },
      after: { archived: false },
    });
  });

  it("is refused while the Pay group or its Legal Entity is Archived", async () => {
    const one = await withCycle("SK");
    await data.archiveSupplementaryCycle(
      one.legalEntityId,
      one.payGroupId,
      one.cycleId,
    );
    await data.archivePayGroup(one.legalEntityId, one.payGroupId);
    const two = await withCycle("SK");
    await data.archiveSupplementaryCycle(
      two.legalEntityId,
      two.payGroupId,
      two.cycleId,
    );
    await data.archiveLegalEntity(two.legalEntityId);

    expect(
      await data.restoreSupplementaryCycle(
        one.legalEntityId,
        one.payGroupId,
        one.cycleId,
      ),
    ).toEqual({ ok: false, failure: "payGroupArchived" });
    expect(
      await data.restoreSupplementaryCycle(
        two.legalEntityId,
        two.payGroupId,
        two.cycleId,
      ),
    ).toEqual({ ok: false, failure: "legalEntityArchived" });
  });
});

describe("archiving the Pay group or Legal Entity", () => {
  it("discards every Cycle's Drafts, leaving the Supplementary cycle open", async () => {
    const { legalEntityId, payGroupId, cycle, cycleId, regular } =
      await withCycle("SI");

    await asBob.archivePayGroup(legalEntityId, payGroupId);

    expect(await schedulesOf(cycle)).toEqual({
      "2026-10-01": { draft: false, versions: ["live"] },
    });
    expect(await schedulesOf(regular)).toEqual({});
    expect((await changesOf(cycle, "2027-01-01"))[0]).toEqual(
      expect.objectContaining({
        kind: "discarded",
        by: bob,
        reason: "Pay group archived",
      }),
    );
    expect(await data.listPayGroupCycles(payGroupId)).toEqual([
      expect.objectContaining({ id: cycleId, archived: false }),
    ]);
  });

  it("discards every Cycle's Drafts of a Legal Entity's Pay groups", async () => {
    const { legalEntityId, cycle, regular } = await withCycle("CZ");

    await data.archiveLegalEntity(legalEntityId);

    expect(await schedulesOf(cycle)).toEqual({
      "2026-10-01": { draft: false, versions: ["live"] },
    });
    expect(await schedulesOf(regular)).toEqual({});
    expect((await changesOf(cycle, "2027-01-01"))[0]).toEqual(
      expect.objectContaining({ reason: "Legal entity archived" }),
    );
  });

  it("brings each cycle back as it was once the Pay group is Restored", async () => {
    const { legalEntityId, payGroupId, cycleId } = await withCycle("PL");
    const open = await addSupplementaryCycle(owner, data, {
      legalEntityId,
      payGroupId,
    });
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);
    await data.archivePayGroup(legalEntityId, payGroupId);

    await data.restorePayGroup(legalEntityId, payGroupId);

    expect(
      Object.fromEntries(
        (await data.listPayGroupCycles(payGroupId)).map(({ id, archived }) => [
          id,
          archived,
        ]),
      ),
    ).toEqual({ [cycleId]: true, [open.cycleId]: false });
  });
});

describe("countDrafts", () => {
  it("counts each Pay group's Drafts and the Cycles they're across", async () => {
    const { legalEntityId, payGroupId, secondId } = await withCycle("LT");
    await data.generateSchedules(regularCycleOf(secondId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    expect(await data.countDrafts(legalEntityId)).toEqual({
      [payGroupId]: { drafts: 3, cycles: 2 },
      [secondId]: { drafts: 1, cycles: 1 },
    });
  });
});
