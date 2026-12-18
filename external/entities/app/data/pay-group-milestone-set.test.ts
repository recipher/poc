// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The cases add Legal Entities, Pay groups and Milestone sets, and change
// which sets are the defaults, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** Acme Construction, a seeded Account in Entities' Copy. */
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

/** Leaves only the seeded sets, the seeded defaults still the defaults. */
afterEach(() => removeAddedMilestoneSets(owner));

/** The id of the Milestone set called `name`. */
async function idOf(name: string) {
  const { id } = await owner
    .selectFrom("milestoneSets")
    .select("id")
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return id;
}

/**
 * Adds a Legal Entity, Internal or belonging to Acme Construction, with a
 * first Monthly Pay group, giving their ids.
 */
async function addLegalEntity(
  legalName: string,
  belongsTo: "internal" | typeof acme = "internal",
  firstPayGroup: PayGroupInput = monthlyPayGroup,
) {
  const result = await data.addLegalEntity({
    belongsTo,
    legalName,
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup,
  });
  if (!result.ok) throw new Error(result.failure);
  const [payGroup] = await data.listPayGroups(result.value.id);
  return { id: result.value.id, monthly: payGroup!.id };
}

const weekly: PayGroupInput = {
  name: "Weekly",
  frequency: "weekly",
  periodStart: "2026-01-05",
  rule: { kind: "last-day" },
  payrollProviderId: null,
  milestoneSetId: null,
};

/** A Pay group's own Changes, newest first. */
async function payGroupChanges(id: string) {
  const { changes } = await readHistory(db, { record: "pay-group", id });
  return changes;
}

describe("a Pay group's effective Milestone set", () => {
  it("is its Pay frequency and Internal kind's default when it names none", async () => {
    const { id, monthly } = await addLegalEntity("Follows Ltd");

    expect(await data.findPayGroup(id, monthly)).toMatchObject({
      milestoneSetId: null,
    });
    expect(await data.findEffectiveMilestoneSet(id, monthly)).toMatchObject({
      name: "Monthly (internal)",
      frequency: "monthly",
      kind: "internal",
      isDefault: true,
    });
  });

  it("is the External default for a Legal Entity that belongs to an Account", async () => {
    const { id, monthly } = await addLegalEntity("Follows Acme Ltd", acme);

    expect(await data.findEffectiveMilestoneSet(id, monthly)).toMatchObject({
      name: "Monthly (external)",
    });
  });

  it("is its own when it names one, staying as the default moves", async () => {
    const spare = await addMilestoneSet(owner, {
      name: "Spare monthly",
      frequency: "monthly",
    });
    const { id, monthly } = await addLegalEntity("Names Ltd", "internal", {
      ...monthlyPayGroup,
      milestoneSetId: spare,
    });
    const other = await addMilestoneSet(owner, {
      name: "Other monthly",
      frequency: "monthly",
    });

    await data.makeMilestoneSetDefault(other);

    expect(await data.findPayGroup(id, monthly)).toMatchObject({
      milestoneSetId: spare,
    });
    expect(await data.findEffectiveMilestoneSet(id, monthly)).toMatchObject({
      id: spare,
      name: "Spare monthly",
      isDefault: false,
      latestVersion: 1,
    });
  });

  it("follows another set made the default at once, when it names none", async () => {
    const { id, monthly } = await addLegalEntity("Moves Ltd");
    const next = await addMilestoneSet(owner, {
      name: "Next monthly",
      frequency: "monthly",
    });

    await data.makeMilestoneSetDefault(next);

    expect(await data.findEffectiveMilestoneSet(id, monthly)).toMatchObject({
      id: next,
      isDefault: true,
    });
  });

  it("is undefined for an unknown, malformed or another Legal Entity's Pay group", async () => {
    const { id, monthly } = await addLegalEntity("Unknown Ltd");
    const { id: other } = await addLegalEntity("Other Ltd");

    expect(
      await data.findEffectiveMilestoneSet(other, monthly),
    ).toBeUndefined();
    expect(await data.findEffectiveMilestoneSet(id, "nope")).toBeUndefined();
    expect(
      await data.findEffectiveMilestoneSet(id, "01KJZZZZZZZZZZZZZZZZZZZZZZ"),
    ).toBeUndefined();
  });
});

describe("a Pay group's newly named Milestone set", () => {
  it("is refused on Add when it's of another frequency or kind, Archived or unknown, adding nothing", async () => {
    const { id } = await addLegalEntity("Refuses Ltd");
    const monthlySet = await addMilestoneSet(owner, {
      name: "A monthly",
      frequency: "monthly",
    });
    const external = await addMilestoneSet(owner, {
      name: "An external weekly",
      kind: "external",
    });
    const archived = await addMilestoneSet(owner, {
      name: "An archived weekly",
      archived: true,
    });

    for (const [milestoneSetId, failure] of [
      [monthlySet, "milestoneSetOtherFrequency"],
      [external, "milestoneSetOtherKind"],
      [archived, "milestoneSetArchived"],
      ["01KJZZZZZZZZZZZZZZZZZZZZZZ", "milestoneSetUnavailable"],
      ["nope", "milestoneSetUnavailable"],
    ]) {
      expect(await data.addPayGroup(id, { ...weekly, milestoneSetId })).toEqual(
        { ok: false, failure },
      );
    }
    expect((await data.listPayGroups(id)).map(({ name }) => name)).toEqual([
      "Monthly",
    ]);
  });

  it("is refused on Add and Edit when it's an Off-cycle milestone set, as the pools never cross", async () => {
    const { id, monthly } = await addLegalEntity("Pools Ltd");
    const offCycle = await addMilestoneSet(owner, {
      name: "A bonus run",
      frequency: null,
    });

    expect(
      await data.addPayGroup(id, { ...weekly, milestoneSetId: offCycle }),
    ).toEqual({ ok: false, failure: "milestoneSetOtherFrequency" });
    expect(
      await data.editPayGroup(id, monthly, {
        ...monthlyPayGroup,
        milestoneSetId: offCycle,
      }),
    ).toEqual({ ok: false, failure: "milestoneSetOtherFrequency" });
  });

  it("is refused for a Legal Entity's first Pay group, adding nothing", async () => {
    const internal = await addMilestoneSet(owner, {
      name: "An internal monthly",
      frequency: "monthly",
    });

    await expect(
      addLegalEntity("First Acme Ltd", acme, {
        ...monthlyPayGroup,
        milestoneSetId: internal,
      }),
    ).rejects.toThrow("milestoneSetOtherKind");
    expect(
      (await data.searchLegalEntities("First Acme")).legalEntities,
    ).toEqual([]);
  });

  it("is refused on Edit when newly chosen and Archived, but kept, Archived, when unchanged", async () => {
    const kept = await addMilestoneSet(owner, {
      name: "Kept monthly",
      frequency: "monthly",
    });
    const newly = await addMilestoneSet(owner, {
      name: "Newly monthly",
      frequency: "monthly",
    });
    const { id, monthly } = await addLegalEntity("Keeps Ltd", "internal", {
      ...monthlyPayGroup,
      milestoneSetId: kept,
    });
    await data.archiveMilestoneSet(kept);
    await data.archiveMilestoneSet(newly);

    expect(
      await data.editPayGroup(id, monthly, {
        ...monthlyPayGroup,
        milestoneSetId: newly,
      }),
    ).toEqual({ ok: false, failure: "milestoneSetArchived" });
    expect(
      await data.editPayGroup(id, monthly, {
        ...monthlyPayGroup,
        name: "Monthly salaried",
        milestoneSetId: kept,
      }),
    ).toMatchObject({
      ok: true,
      value: { name: "Monthly salaried", milestoneSetId: kept },
    });
  });

  it("is cleared, for the default, by a change of Pay frequency", async () => {
    const named = await addMilestoneSet(owner, {
      name: "Named monthly",
      frequency: "monthly",
    });
    const { id, monthly } = await addLegalEntity("Clears Ltd", "internal", {
      ...monthlyPayGroup,
      milestoneSetId: named,
    });

    const edited = await data.editPayGroup(id, monthly, {
      ...weekly,
      milestoneSetId: named,
    });

    expect(edited).toMatchObject({ ok: true, value: { milestoneSetId: null } });
    expect(await data.findEffectiveMilestoneSet(id, monthly)).toMatchObject({
      name: "Weekly (internal)",
    });
  });

  it("may be one of the new Pay frequency's, chosen with it", async () => {
    const named = await addMilestoneSet(owner, {
      name: "Named monthly",
      frequency: "monthly",
    });
    const weeklySet = await addMilestoneSet(owner, { name: "Named weekly" });
    const { id, monthly } = await addLegalEntity("Swaps Ltd", "internal", {
      ...monthlyPayGroup,
      milestoneSetId: named,
    });

    expect(
      await data.editPayGroup(id, monthly, {
        ...weekly,
        milestoneSetId: weeklySet,
      }),
    ).toMatchObject({ ok: true, value: { milestoneSetId: weeklySet } });
  });
});

describe("a Pay group's Changes", () => {
  it("record Default, or the named set's name, never the default's name", async () => {
    const named = await addMilestoneSet(owner, {
      name: "Recorded monthly",
      frequency: "monthly",
    });
    const { id, monthly } = await addLegalEntity("Records Ltd");

    await data.editPayGroup(id, monthly, {
      ...monthlyPayGroup,
      milestoneSetId: named,
    });
    await data.editPayGroup(id, monthly, monthlyPayGroup);

    const [following, naming, added] = await payGroupChanges(monthly);
    expect(added).toMatchObject({
      kind: "added",
      after: { milestoneSet: "Default" },
    });
    expect(naming).toMatchObject({
      kind: "edited",
      before: { milestoneSet: "Default" },
      after: { milestoneSet: "Recorded monthly" },
    });
    expect(Object.keys(naming!.after)).toEqual(["milestoneSet"]);
    expect(following).toMatchObject({
      before: { milestoneSet: "Recorded monthly" },
      after: { milestoneSet: "Default" },
    });
  });

  it("record the named set's name in an Added Change", async () => {
    const weeklySet = await addMilestoneSet(owner, { name: "Added weekly" });
    const { id } = await addLegalEntity("Adds Ltd");

    const added = await data.addPayGroup(id, {
      ...weekly,
      milestoneSetId: weeklySet,
    });
    if (!added.ok) throw new Error(added.failure);

    expect((await payGroupChanges(added.value.id))[0]).toMatchObject({
      after: { milestoneSet: "Added weekly" },
    });
  });
});

describe("listMilestoneSetChoices", () => {
  it("gives the open sets with a Pay frequency, of a kind if given, and any kept, by name", async () => {
    const archived = await addMilestoneSet(owner, {
      name: "Aardvark weekly",
      archived: true,
    });
    await addMilestoneSet(owner, { name: "Abacus weekly", archived: true });
    await addMilestoneSet(owner, { name: "Aaron weekly", kind: "external" });

    const choices = await data.listMilestoneSetChoices({
      kind: "internal",
      keep: [archived, null],
    });

    expect(choices.map(({ name }) => name)).toEqual([
      "Aardvark weekly",
      "Annually (internal)",
      "Fortnightly (internal)",
      "Four-weekly (internal)",
      "Half-yearly (internal)",
      "Monthly (internal)",
      "Quarterly (internal)",
      "Semi-monthly (internal)",
      "Weekly (internal)",
    ]);
    expect(choices[0]).toEqual({
      id: archived,
      name: "Aardvark weekly",
      frequency: "weekly",
      kind: "internal",
      isDefault: false,
      archived: true,
    });
    expect(
      (await data.listMilestoneSetChoices()).map(({ name }) => name),
    ).toContain("Aaron weekly");
  });
});

describe("listMilestoneSetUsedBy", () => {
  /** Archives the Legal Entity with `id`. */
  const archiveLegalEntity = (id: string) =>
    owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", id)
      .execute();
  /** Archives the Pay group with `id`. */
  const archivePayGroup = (id: string) =>
    owner
      .updateTable("payGroups")
      .set({ archived: true })
      .where("id", "=", id)
      .execute();

  it("splits the open Pay groups into those that follow it as the default and those that name it, by legal name", async () => {
    const next = await addMilestoneSet(owner, { name: "Used weekly" });
    await data.makeMilestoneSetDefault(next);
    await addLegalEntity("Zulu Uses Ltd", "internal", weekly);
    const { id: alpha } = await addLegalEntity(
      "Alpha Uses Ltd",
      "internal",
      weekly,
    );
    const named = await data.addPayGroup(alpha, {
      ...weekly,
      name: "Named",
      milestoneSetId: next,
    });
    if (!named.ok) throw new Error(named.failure);
    // An External Legal Entity's follows the External default.
    await addLegalEntity("Acme Uses Ltd", acme, weekly);

    const usedBy = await data.listMilestoneSetUsedBy(next);

    // The seeded Weekly Pay groups, and other cases', follow it too.
    expect(
      usedBy.following
        .filter(({ legalEntity }) => legalEntity.legalName.includes(" Uses "))
        .map(({ name, legalEntity }) => [legalEntity.legalName, name]),
    ).toEqual([
      ["Alpha Uses Ltd", "Weekly"],
      ["Zulu Uses Ltd", "Weekly"],
    ]);
    expect(usedBy.naming).toEqual([
      {
        id: named.value.id,
        name: "Named",
        archived: false,
        legalEntity: {
          id: alpha,
          legalName: "Alpha Uses Ltd",
          country: "GB",
          archived: false,
        },
      },
    ]);
  });

  it("loses its following to another set made the default", async () => {
    const was = await addMilestoneSet(owner, { name: "Was weekly" });
    await data.makeMilestoneSetDefault(was);
    await addLegalEntity("Was Ltd", "internal", weekly);

    await data.makeMilestoneSetDefault(await idOf("Weekly (internal)"));

    expect(await data.listMilestoneSetUsedBy(was)).toEqual({
      following: [],
      naming: [],
      cycles: [],
      offCycles: [],
    });
  });

  it("leaves Archived Pay groups, and those of Archived Legal Entities, out unless asked for them, marked Archived", async () => {
    const set = await addMilestoneSet(owner, { name: "Archive weekly" });
    const { id, monthly } = await addLegalEntity(
      "Archive Uses Ltd",
      "internal",
      { ...weekly, milestoneSetId: set },
    );
    const { id: closed } = await addLegalEntity("Closed Uses Ltd", "internal", {
      ...weekly,
      milestoneSetId: set,
    });
    await archiveLegalEntity(closed);
    const second = await data.addPayGroup(id, {
      ...weekly,
      name: "Second",
      milestoneSetId: set,
    });
    if (!second.ok) throw new Error(second.failure);
    await archivePayGroup(second.value.id);

    expect(
      (await data.listMilestoneSetUsedBy(set)).naming.map(({ id }) => id),
    ).toEqual([monthly]);
    expect(
      (await data.listMilestoneSetUsedBy(set, { archived: true })).naming.map(
        ({ name, archived, legalEntity }) => [
          legalEntity.legalName,
          name,
          archived,
        ],
      ),
    ).toEqual([
      ["Archive Uses Ltd", "Weekly", false],
      ["Archive Uses Ltd", "Second", true],
      ["Closed Uses Ltd", "Weekly", true],
    ]);
  });

  it("is empty for an unused, unknown or malformed set", async () => {
    const unused = await addMilestoneSet(owner, { name: "Unused weekly" });

    for (const id of [
      unused,
      "01KJZZZZZZZZZZZZZZZZZZZZZZ",
      "nope",
      undefined,
    ]) {
      expect(await data.listMilestoneSetUsedBy(id)).toEqual({
        following: [],
        naming: [],
        cycles: [],
        offCycles: [],
      });
    }
  });
});
