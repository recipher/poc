// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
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
