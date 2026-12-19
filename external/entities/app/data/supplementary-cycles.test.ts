// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { Country } from "@poc/ui/lib/countries";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import {
  regularCycleOf,
  type SupplementaryCycleKey,
} from "../lib/schedules/schedule-keys.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { SupplementaryCycleInput } from "./supplementary-cycles.server.ts";

// The cases add Legal Entities and their Supplementary cycles, so they get
// their own database. Each case adds its own Legal Entity.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** Adds, through `data`, an Internal Legal Entity with one Monthly Pay group. Their ids. */
async function addPayGroup() {
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName: `Payroll ${newId()} Ltd`,
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  const [payGroup] = await data.listPayGroups(added.value.id);
  return { legalEntityId: added.value.id, payGroupId: payGroup!.id };
}

const quarterlyBonus: SupplementaryCycleInput = {
  name: "Quarterly bonus",
  frequency: "quarterly",
  periodStart: "2027-01-01",
  rule: { kind: "days-after-end", days: 25 },
  milestoneSetId: null,
};

describe("addSupplementaryCycle", () => {
  it("adds a cycle to the Pay group, by the User, its Added Change on the Legal Entity's Changes", async () => {
    const { legalEntityId, payGroupId } = await addPayGroup();

    const added = await data.addSupplementaryCycle(
      legalEntityId,
      payGroupId,
      quarterlyBonus,
    );

    if (!added.ok) throw new Error(added.failure);
    const cycle = added.value;
    expect(cycle).toMatchObject({
      payGroupId,
      name: "Quarterly bonus",
      frequency: "quarterly",
      periodStart: "2027-01-01",
      rule: { kind: "days-after-end", days: 25 },
      milestoneSetId: null,
      archived: false,
    });
    expect(await data.listSupplementaryCycles(legalEntityId)).toEqual([
      expect.objectContaining({
        id: cycle.id,
        name: "Quarterly bonus",
        // The default it follows: Quarterly's, of an Internal one.
        milestoneSet: expect.objectContaining({
          name: "Quarterly (internal)",
        }),
      }),
    ]);
    const { changes } = await data.listChanges(legalEntityId);
    expect(changes[0]).toMatchObject({
      record: "supplementary-cycle",
      recordId: cycle.id,
      kind: "added",
      by: alice,
      after: {
        payGroupId,
        name: "Quarterly bonus",
        frequency: "quarterly",
        periodStart: "2027-01-01",
        rule: { kind: "days-after-end", days: 25 },
        milestoneSet: "Default",
        archived: false,
      },
    });
  });

  it("refuses a name another of the Pay group's cycles has, ignoring case, Archived ones included", async () => {
    const { legalEntityId, payGroupId } = await addPayGroup();
    const first = await data.addSupplementaryCycle(
      legalEntityId,
      payGroupId,
      quarterlyBonus,
    );
    if (!first.ok) throw new Error(first.failure);
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", first.value.id)
      .execute();

    expect(
      await data.addSupplementaryCycle(legalEntityId, payGroupId, {
        ...quarterlyBonus,
        name: "QUARTERLY BONUS",
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Quarterly bonus", archived: true },
    });
    const other = await addPayGroup();
    expect(
      await data.addSupplementaryCycle(
        other.legalEntityId,
        other.payGroupId,
        quarterlyBonus,
      ),
    ).toMatchObject({ ok: true });
  });

  it("refuses the second of two cycles of one name added at once", async () => {
    const { legalEntityId, payGroupId } = await addPayGroup();

    const results = await Promise.all([
      data.addSupplementaryCycle(legalEntityId, payGroupId, quarterlyBonus),
      data.addSupplementaryCycle(legalEntityId, payGroupId, quarterlyBonus),
    ]);

    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(results.find(({ ok }) => !ok)).toMatchObject({
      failure: "nameTaken",
    });
  });

  it("names a Milestone set of its frequency and the Pay group's kind", async () => {
    const { legalEntityId, payGroupId } = await addPayGroup();
    const set = await addMilestoneSet(owner, {
      name: `Bonus ${newId()}`,
      frequency: "quarterly",
    });

    const added = await data.addSupplementaryCycle(legalEntityId, payGroupId, {
      ...quarterlyBonus,
      milestoneSetId: set,
    });

    expect(added).toMatchObject({ ok: true, value: { milestoneSetId: set } });
  });

  it.each([
    ["gone", "milestoneSetUnavailable", null],
    [
      "of another frequency",
      "milestoneSetOtherFrequency",
      { frequency: "monthly" },
    ],
    ["of another kind", "milestoneSetOtherKind", { kind: "external" }],
    ["Archived", "milestoneSetArchived", { archived: true }],
    [
      "in the Off-cycle pool",
      "milestoneSetOtherFrequency",
      { frequency: null },
    ],
  ] as const)(
    "refuses a Milestone set that's %s",
    async (_, failure, columns) => {
      const { legalEntityId, payGroupId } = await addPayGroup();
      const milestoneSetId =
        columns === null
          ? newId()
          : await addMilestoneSet(owner, {
              name: `Set ${newId()}`,
              frequency: "quarterly",
              ...columns,
            });

      expect(
        await data.addSupplementaryCycle(legalEntityId, payGroupId, {
          ...quarterlyBonus,
          milestoneSetId,
        }),
      ).toEqual({ ok: false, failure });
    },
  );

  it("refuses an Archived Pay group or Legal Entity", async () => {
    const one = await addPayGroup();
    await data.addPayGroup(one.legalEntityId, {
      ...monthlyPayGroup,
      name: "Another",
    });
    const archived = await data.archivePayGroup(
      one.legalEntityId,
      one.payGroupId,
    );
    if (!archived.ok) throw new Error(archived.failure);
    const two = await addPayGroup();
    await data.archiveLegalEntity(two.legalEntityId);

    expect(
      await data.addSupplementaryCycle(
        one.legalEntityId,
        one.payGroupId,
        quarterlyBonus,
      ),
    ).toEqual({ ok: false, failure: "payGroupArchived" });
    expect(
      await data.addSupplementaryCycle(
        two.legalEntityId,
        two.payGroupId,
        quarterlyBonus,
      ),
    ).toEqual({ ok: false, failure: "legalEntityArchived" });
  });

  it("refuses another Legal Entity's Pay group, or an unknown one", async () => {
    const one = await addPayGroup();
    const two = await addPayGroup();

    for (const [legalEntityId, payGroupId] of [
      [one.legalEntityId, two.payGroupId],
      [one.legalEntityId, newId()],
      ["nonsense", one.payGroupId],
    ]) {
      expect(
        await data.addSupplementaryCycle(
          legalEntityId!,
          payGroupId!,
          quarterlyBonus,
        ),
      ).toEqual({ ok: false, failure: "notFound" });
    }
  });
});

describe("listSupplementaryCycles", () => {
  it("lists the Legal Entity's cycles, open ones first, each by name, ignoring case", async () => {
    const { legalEntityId, payGroupId } = await addPayGroup();
    for (const name of ["b bonus", "A bonus", "c bonus"]) {
      await data.addSupplementaryCycle(legalEntityId, payGroupId, {
        ...quarterlyBonus,
        name,
      });
    }
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("name", "=", "A bonus")
      .where("payGroupId", "=", payGroupId)
      .execute();

    expect(
      (await data.listSupplementaryCycles(legalEntityId)).map(
        ({ name }) => name,
      ),
    ).toEqual(["b bonus", "c bonus", "A bonus"]);
    expect(await data.listSupplementaryCycles("nonsense")).toEqual([]);
  });
});

describe("editSupplementaryCycle, once the cycle has Schedules (ADR 0060, per Cycle)", () => {
  /** Today: Friday 11 December 2026, so Oct – Dec 2026 is the first quarter. */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Makes the cycle `cycle`'s Draft of `first` Live, as the owner. */
  async function makeLive(cycle: SupplementaryCycleKey, first: string) {
    await owner
      .updateTable("schedules")
      .set({
        state: "live",
        number: 1,
        approvedAt: new Date(),
        approvedBy: alice,
      })
      .where("supplementaryCycleId", "=", cycle.supplementaryCycleId)
      .where("periodFirstDay", "=", first)
      .execute();
  }

  /**
   * A Quarterly cycle of a Monthly Pay group in `country`, with Drafts for
   * Oct – Dec 2026 and Jan – Mar 2027, Oct – Dec made Live if `live`.
   */
  async function cycleWithSchedules(country: Country, live: boolean) {
    const added = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    const cycle = await addSupplementaryCycle(owner, data, added, {
      name: "Bonus",
    });
    await data.generateSchedules(cycle.cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    if (live) await makeLive(cycle.cycle, "2026-10-01");
    const input: SupplementaryCycleInput = {
      name: "Bonus",
      frequency: "quarterly",
      periodStart: "2026-01-01",
      rule: { kind: "last-day" },
      milestoneSetId: cycle.milestoneSetId,
    };
    return { ...added, ...cycle, input };
  }

  it("refuses a new Pay frequency or Period start once the cycle has its own Live Schedule", async () => {
    const { legalEntityId, payGroupId, cycleId, input } =
      await cycleWithSchedules("GR", true);

    for (const change of [
      { frequency: "half-yearly", milestoneSetId: null },
      { periodStart: "2026-02-01" },
    ] as const) {
      expect(
        await data.editSupplementaryCycle(legalEntityId, payGroupId, cycleId, {
          ...input,
          ...change,
        }),
      ).toEqual({ ok: false, failure: "structureFixed" });
    }
    expect(
      await data.findSupplementaryCycle(legalEntityId, payGroupId, cycleId),
    ).toMatchObject({ frequency: "quarterly", periodStart: "2026-01-01" });
    expect(await data.findSupplementaryCycleStructure(cycleId)).toEqual({
      fixed: true,
      drafts: 1,
    });
  });

  it("leaves them editable when only the Regular cycle's or another cycle's Schedules are Live", async () => {
    const ids = await cycleWithSchedules("HU", false);
    const other = await addSupplementaryCycle(owner, data, ids, {
      name: "Other",
    });
    await data.generateSchedules(other.cycle, {
      from: "2026-10-01",
      to: "2026-10-01",
    });
    await makeLive(other.cycle, "2026-10-01");
    await data.generateSchedules(regularCycleOf(ids.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });
    const [december] = await data.listSchedules(ids.payGroupId);
    await data.approveSchedules(ids.payGroupId, [december!.draft!.id]);

    expect(await data.findSupplementaryCycleStructure(ids.cycleId)).toEqual({
      fixed: false,
      drafts: 2,
    });
    expect(
      await data.editSupplementaryCycle(
        ids.legalEntityId,
        ids.payGroupId,
        ids.cycleId,
        { ...ids.input, periodStart: "2026-02-01" },
      ),
    ).toMatchObject({ ok: true, value: { periodStart: "2026-02-01" } });
  });

  it("discards the cycle's Drafts with a new Pay frequency, each with a `discarded` Change, leaving other Cycles' be", async () => {
    const ids = await cycleWithSchedules("RO", false);
    await data.generateSchedules(regularCycleOf(ids.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    const edited = await data.editSupplementaryCycle(
      ids.legalEntityId,
      ids.payGroupId,
      ids.cycleId,
      { ...ids.input, frequency: "half-yearly", milestoneSetId: null },
    );

    expect(edited).toMatchObject({ ok: true });
    expect(
      (await data.listCycleSchedules(ids.cycle)).filter(({ draft }) => draft),
    ).toEqual([]);
    for (const first of ["2026-10-01", "2027-01-01"]) {
      const { changes } = await readHistory(db, {
        record: "schedule",
        id: `${ids.payGroupId}/${ids.cycleId}/${first}`,
      });
      expect(changes[0]).toMatchObject({
        kind: "discarded",
        by: alice,
        reason: "Pay frequency or period start changed",
        after: {},
      });
    }
    const [december] = await data.listSchedules(ids.payGroupId);
    expect(december!.draft).toBeDefined();
  });

  it("keeps the name, Pay date rule and Milestone set editable once Live, making the Drafts Out of date, with an Edited Change", async () => {
    const ids = await cycleWithSchedules("SI", true);
    const set = await addMilestoneSet(owner, {
      name: `Bonus ${newId()}`,
      frequency: "quarterly",
      milestones: [funding, payDateMilestone],
    });

    const edited = await data.editSupplementaryCycle(
      ids.legalEntityId,
      ids.payGroupId,
      ids.cycleId,
      {
        ...ids.input,
        name: "Quarterly bonus",
        rule: { kind: "days-before-end", days: 2 },
        milestoneSetId: set,
      },
    );

    expect(edited).toMatchObject({
      ok: true,
      value: {
        name: "Quarterly bonus",
        rule: { kind: "days-before-end", days: 2 },
        milestoneSetId: set,
      },
    });
    const [october, january] = await data.listCycleSchedules(ids.cycle);
    expect(october!.versions.map(({ state }) => state)).toEqual(["live"]);
    expect(january!.draft).toMatchObject({ outOfDate: true });
    const { changes } = await data.listChanges(ids.legalEntityId);
    expect(changes[0]).toMatchObject({
      record: "supplementary-cycle",
      recordId: ids.cycleId,
      kind: "edited",
      by: alice,
      before: { name: "Bonus" },
      after: { name: "Quarterly bonus" },
    });
  });

  it("writes nothing for a save that changes nothing", async () => {
    const ids = await cycleWithSchedules("LT", true);
    const before = await data.listChanges(ids.legalEntityId);

    expect(
      await data.editSupplementaryCycle(
        ids.legalEntityId,
        ids.payGroupId,
        ids.cycleId,
        ids.input,
      ),
    ).toMatchObject({ ok: true });
    expect((await data.listChanges(ids.legalEntityId)).changes).toEqual(
      before.changes,
    );
  });

  it("checks the Milestone set again with a new Pay frequency, its own included", async () => {
    const ids = await cycleWithSchedules("LV", false);

    expect(
      await data.editSupplementaryCycle(
        ids.legalEntityId,
        ids.payGroupId,
        ids.cycleId,
        { ...ids.input, frequency: "half-yearly" },
      ),
    ).toEqual({ ok: false, failure: "milestoneSetOtherFrequency" });
  });

  it("refuses a name another of the Pay group's cycles has, but not its own in another case", async () => {
    const ids = await cycleWithSchedules("EE", false);
    await addSupplementaryCycle(owner, data, ids, { name: "Other" });

    expect(
      await data.editSupplementaryCycle(
        ids.legalEntityId,
        ids.payGroupId,
        ids.cycleId,
        { ...ids.input, name: "OTHER" },
      ),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Other", archived: false },
    });
    expect(
      await data.editSupplementaryCycle(
        ids.legalEntityId,
        ids.payGroupId,
        ids.cycleId,
        { ...ids.input, name: "BONUS" },
      ),
    ).toMatchObject({ ok: true, value: { name: "BONUS" } });
  });

  it("refuses an Archived cycle, Pay group or Legal Entity, and another Pay group's cycle", async () => {
    const one = await cycleWithSchedules("HR", false);
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", one.cycleId)
      .execute();
    const two = await cycleWithSchedules("CZ", false);
    await data.addPayGroup(two.legalEntityId, {
      ...monthlyPayGroup,
      name: "Another",
    });
    await data.archivePayGroup(two.legalEntityId, two.payGroupId);
    const three = await cycleWithSchedules("SK", false);
    await data.archiveLegalEntity(three.legalEntityId);

    const edit = (
      ids: {
        legalEntityId: string;
        payGroupId: string;
        input: SupplementaryCycleInput;
      },
      cycleId: string,
    ) =>
      data.editSupplementaryCycle(ids.legalEntityId, ids.payGroupId, cycleId, {
        ...ids.input,
        name: "Renamed",
      });
    expect(await edit(one, one.cycleId)).toEqual({
      ok: false,
      failure: "supplementaryCycleArchived",
    });
    expect(await edit(two, two.cycleId)).toEqual({
      ok: false,
      failure: "payGroupArchived",
    });
    expect(await edit(three, three.cycleId)).toEqual({
      ok: false,
      failure: "legalEntityArchived",
    });
    expect(await edit(one, two.cycleId)).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(
      await data.findSupplementaryCycle(
        one.legalEntityId,
        one.payGroupId,
        two.cycleId,
      ),
    ).toBeUndefined();
  });
});
