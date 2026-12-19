// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { newId, SYSTEM } from "@poc/db";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { regularCycleOf, type CycleKey } from "../lib/schedules/schedule-keys";

// The cases add Legal Entities, generate their Schedules and approve
// them, so they get their own database. Each uses a Country of its own,
// with a small invented calendar.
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

/** Funding and the Pay date of Dec 2026, on a calendar with no Holidays. */
const plainDecember = [
  { milestone: "Funding", gapAlone: "2026-12-29", landed: "2026-12-29" },
  { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-31" },
];

/** As `plainDecember`, with the 31st a Holiday. */
const yearsEndDecember = [
  { milestone: "Funding", gapAlone: "2026-12-28", landed: "2026-12-28" },
  { milestone: "Pay date", gapAlone: "2026-12-31", landed: "2026-12-30" },
];

describe("approveSchedules", () => {
  it("makes each chosen Draft Live, version 1, approved by the User, with an `approved` Change", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "FR");
    await holdCountryYears(owner, "FR", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    const ids = await draftIds(payGroupId);

    const approved = await data.approveSchedules(payGroupId, [
      ids["2026-12-01"]!,
    ]);

    expect(approved).toEqual({
      ok: true,
      value: [{ first: "2026-12-01", number: 1 }],
    });
    const [december, january] = await data.listSchedules(payGroupId);
    expect(december).toEqual({
      first: "2026-12-01",
      last: "2026-12-31",
      draft: undefined,
      versions: [
        expect.objectContaining({
          number: 1,
          state: "live",
          approvedBy: alice,
          approvedAt: new Date("2026-12-11T12:00:00Z"),
          dates: plainDecember,
        }),
      ],
    });
    expect(january).toEqual(
      expect.objectContaining({
        draft: expect.objectContaining({ id: ids["2027-01-01"] }),
        versions: [],
      }),
    );
    expect((await changesOf(payGroupId, "2026-12-01"))[0]).toEqual(
      expect.objectContaining({
        kind: "approved",
        by: alice,
        before: null,
        after: { number: 1, dates: plainDecember },
      }),
    );
  });

  it("approves over a Live Schedule as the next version, Superseding it, with its dates as the Change's before", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "ES");
    await holdCountryYears(owner, "ES", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2026-12-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await data.approveSchedules(
      payGroupId,
      Object.values(await draftIds(payGroupId)),
    );
    await holdCountryYears(
      owner,
      "ES",
      { 2026: { Nochevieja: "2026-12-31" } },
      2,
    );
    await asBob.generateSchedules(regularCycleOf(payGroupId), range);

    const approved = await asBob.approveSchedules(
      payGroupId,
      Object.values(await draftIds(payGroupId)),
    );

    expect(approved).toEqual({
      ok: true,
      value: [{ first: "2026-12-01", number: 2 }],
    });
    const [december] = await data.listSchedules(payGroupId);
    expect(december!.draft).toBeUndefined();
    expect(december!.versions).toEqual([
      expect.objectContaining({
        number: 2,
        state: "live",
        approvedBy: bob,
        dates: yearsEndDecember,
      }),
      expect.objectContaining({
        number: 1,
        state: "superseded",
        approvedBy: alice,
        dates: plainDecember,
      }),
    ]);
    expect((await changesOf(payGroupId, "2026-12-01"))[0]).toEqual(
      expect.objectContaining({
        kind: "approved",
        by: bob,
        before: { number: 1, dates: plainDecember },
        after: { number: 2, dates: yearsEndDecember },
      }),
    );
  });

  it("approves Drafts in any order, leaving the others Drafts", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "IT");
    await holdCountryYears(owner, "IT", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });
    const ids = await draftIds(payGroupId);

    await data.approveSchedules(payGroupId, [ids["2027-02-01"]!]);
    await data.approveSchedules(payGroupId, [ids["2026-12-01"]!]);

    expect(
      (await data.listSchedules(payGroupId)).map(({ draft, versions }) => [
        draft ? "draft" : null,
        ...versions.map(({ number, state }) => `${state} ${number}`),
      ]),
    ).toEqual([[null, "live 1"], ["draft"], [null, "live 1"]]);
  });

  it("gives a regenerated period that matches Live no Draft", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "BE");
    await holdCountryYears(owner, "BE", { 2026: {}, 2027: {} });
    const range = { from: "2026-12-01", to: "2026-12-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), range);
    await data.approveSchedules(
      payGroupId,
      Object.values(await draftIds(payGroupId)),
    );

    const again = await data.generateSchedules(
      regularCycleOf(payGroupId),
      range,
    );

    expect(again.ok && again.value.outcomes).toEqual([
      { first: "2026-12-01", kind: "unchanged" },
    ]);
    const [december] = await data.listSchedules(payGroupId);
    expect(december!.draft).toBeUndefined();
    expect(december!.versions.map(({ number }) => number)).toEqual([1]);
  });

  it("approves nothing if a chosen Draft was replaced, discarded or approved since", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "AT");
    await holdCountryYears(owner, "AT", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    const ids = await draftIds(payGroupId);
    // January's Draft replaced by a new one.
    await holdCountryYears(owner, "AT", { 2027: { Neujahr: "2027-01-29" } }, 2);
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2027-01-01",
      to: "2027-01-01",
    });

    expect(await data.approveSchedules(payGroupId, Object.values(ids))).toEqual(
      { ok: false, failure: "changed" },
    );
    await data.approveSchedules(payGroupId, [ids["2026-12-01"]!]);
    expect(
      await data.approveSchedules(payGroupId, [ids["2026-12-01"]!]),
    ).toEqual({ ok: false, failure: "changed" });
    expect(
      (await data.listSchedules(payGroupId)).map(
        ({ versions }) => versions.length,
      ),
    ).toEqual([1, 0]);
  });

  it("approves nothing for an Archived Pay group or Legal Entity", async () => {
    const range = { from: "2026-12-01", to: "2026-12-01" };
    const archivedPayGroup = await addSchedulablePayGroup(owner, data, "DK");
    const archivedLegalEntity = await addSchedulablePayGroup(owner, data, "DK");
    await holdCountryYears(owner, "DK", { 2026: {}, 2027: {} });
    await data.generateSchedules(
      regularCycleOf(archivedPayGroup.payGroupId),
      range,
    );
    await data.generateSchedules(
      regularCycleOf(archivedLegalEntity.payGroupId),
      range,
    );
    const chosen = {
      payGroup: Object.values(await draftIds(archivedPayGroup.payGroupId)),
      legalEntity: Object.values(
        await draftIds(archivedLegalEntity.payGroupId),
      ),
    };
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
      await data.approveSchedules(archivedPayGroup.payGroupId, chosen.payGroup),
    ).toEqual({ ok: false, failure: "payGroupArchived" });
    expect(
      await data.approveSchedules(
        archivedLegalEntity.payGroupId,
        chosen.legalEntity,
      ),
    ).toEqual({ ok: false, failure: "legalEntityArchived" });
    expect(
      await data.approveSchedules(archivedLegalEntity.legalEntityId, []),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("approves nothing if a chosen period is wholly past", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "FI");
    await holdCountryYears(owner, "FI", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    const ids = Object.values(await draftIds(payGroupId));
    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));

    expect(await data.approveSchedules(payGroupId, ids)).toEqual({
      ok: false,
      failure: "periodPast",
    });
    expect(
      (await data.listSchedules(payGroupId)).every(
        ({ versions }) => versions.length === 0,
      ),
    ).toBe(true);
  });
});

/** The ids of the Cycle `cycle`'s Drafts, by their periods' first days. */
async function cycleDraftIds(cycle: CycleKey) {
  return Object.fromEntries(
    (await data.listCycleSchedules(cycle)).flatMap(({ first, draft }) =>
      draft ? [[first, draft.id]] : [],
    ),
  );
}

/**
 * A Pay group in `country` with Drafts of its Regular cycle for Dec 2026
 * and of a Quarterly Supplementary cycle for Oct–Dec 2026.
 */
async function draftsInTwoCycles(country: Country) {
  const added = await addSchedulablePayGroup(owner, data, country);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  const supplementary = await addSupplementaryCycle(owner, data, added);
  const regular = regularCycleOf(added.payGroupId);
  await data.generateSchedules(regular, {
    from: "2026-12-01",
    to: "2026-12-01",
  });
  await data.generateSchedules(supplementary.cycle, {
    from: "2026-10-01",
    to: "2026-10-01",
  });
  const ids = {
    regular: (await cycleDraftIds(regular))["2026-12-01"]!,
    supplementary: (await cycleDraftIds(supplementary.cycle))["2026-10-01"]!,
  };
  return {
    ...added,
    ...supplementary,
    milestoneSetId: added.milestoneSetId,
    regular,
    ids,
  };
}

describe("approveSchedules across Cycles", () => {
  it("approves a Regular and a Supplementary cycle's Drafts together, each the next version of its own key", async () => {
    const { payGroupId, cycle, cycleId, regular, ids } =
      await draftsInTwoCycles("MT");

    const approved = await data.approveSchedules(payGroupId, [
      ids.regular,
      ids.supplementary,
    ]);

    expect(approved).toEqual({
      ok: true,
      value: expect.arrayContaining([
        { first: "2026-12-01", number: 1 },
        { first: "2026-10-01", number: 1 },
      ]),
    });
    for (const each of [regular, cycle]) {
      expect(
        (await data.listCycleSchedules(each)).map(({ draft, versions }) => ({
          draft,
          versions: versions.map(({ number, state }) => ({ number, state })),
        })),
      ).toEqual([
        { draft: undefined, versions: [{ number: 1, state: "live" }] },
      ]);
    }
    const { changes } = await readHistory(db, {
      record: "schedule",
      id: `${payGroupId}/${cycleId}/2026-10-01`,
    });
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "approved",
        after: expect.objectContaining({ number: 1 }),
      }),
    );
  });

  it("approves nothing, of any Cycle, if a chosen Draft's Supplementary cycle is Archived", async () => {
    const { payGroupId, cycleId, regular, ids } = await draftsInTwoCycles("CY");
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", cycleId)
      .execute();

    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.supplementary]),
    ).toEqual({ ok: false, failure: "supplementaryCycleArchived" });
    expect(
      (await data.listCycleSchedules(regular)).map(
        ({ versions }) => versions.length,
      ),
    ).toEqual([0]);
  });

  it("approves nothing, of any Cycle, if a chosen Supplementary cycle's period is wholly past", async () => {
    const { payGroupId, regular, ids } = await draftsInTwoCycles("EE");
    // December's Regular period is past too: January's isn't.
    await data.generateSchedules(regular, {
      from: "2027-01-01",
      to: "2027-01-01",
    });
    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));

    expect(
      await data.approveSchedules(payGroupId, [
        (await cycleDraftIds(regular))["2027-01-01"]!,
        ids.supplementary,
      ]),
    ).toEqual({ ok: false, failure: "periodPast" });
  });

  it("approves nothing, of any Cycle, if a chosen Supplementary cycle's Draft was replaced since", async () => {
    const { payGroupId, cycle, ids } = await draftsInTwoCycles("LV");
    await holdCountryYears(owner, "LV", { 2026: { Jāņi: "2026-12-31" } }, 2);
    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2026-10-01",
    });

    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.supplementary]),
    ).toEqual({ ok: false, failure: "changed" });
  });

  it("approves nothing once the Pay group's Payroll provider changes, naming every Cycle's Drafts it makes Out of date", async () => {
    const { legalEntityId, payGroupId, milestoneSetId, cycle, regular, ids } =
      await draftsInTwoCycles("SI");
    const payrollProviderId = newId();
    await owner
      .insertInto("payrollProviders")
      .values({
        id: payrollProviderId,
        name: `Payroll ${payrollProviderId}`,
        country: "SI",
        kind: "external",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    const [payGroup] = await data.listPayGroups(legalEntityId);
    const edited = await data.editPayGroup(legalEntityId, payGroupId, {
      name: payGroup!.name,
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      payrollProviderId,
      milestoneSetId,
    });
    if (!edited.ok) throw new Error(edited.failure);

    expect(
      await data.approveSchedules(payGroupId, [ids.regular, ids.supplementary]),
    ).toEqual({
      ok: false,
      failure: "outOfDate",
      outOfDate: [
        {
          kind: "cycle",
          cycle: regular,
          first: "2026-12-01",
          last: "2026-12-31",
        },
        { kind: "cycle", cycle, first: "2026-10-01", last: "2026-12-31" },
      ],
    });
    for (const each of [regular, cycle]) {
      expect(
        (await data.listCycleSchedules(each)).map(({ draft, versions }) => [
          draft?.outOfDate,
          versions.length,
        ]),
      ).toEqual([[true, 0]]);
    }
  });
});

describe("discardSchedules across Cycles", () => {
  it("discards a Regular and a Supplementary cycle's Drafts together, each with a `discarded` Change of its own key", async () => {
    const { payGroupId, cycle, cycleId, regular, ids } =
      await draftsInTwoCycles("HR");

    expect(
      await data.discardSchedules(payGroupId, [ids.regular, ids.supplementary]),
    ).toEqual({
      ok: true,
      value: expect.arrayContaining([
        { first: "2026-12-01" },
        { first: "2026-10-01" },
      ]),
    });
    expect(await data.listCycleSchedules(regular)).toEqual([]);
    expect(await data.listCycleSchedules(cycle)).toEqual([]);
    const { changes } = await readHistory(db, {
      record: "schedule",
      id: `${payGroupId}/${cycleId}/2026-10-01`,
    });
    expect(changes[0]).toEqual(
      expect.objectContaining({ kind: "discarded", reason: "Discarded" }),
    );
  });
});
