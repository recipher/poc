// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The cases add Legal Entities, Pay groups and Payroll providers, and
// Archive some, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";
const lohnwerk = "01KJ4M8Z2B3W5Q6R7T8V9PP005";
const unknown = "01KJZZZZZZZZZZZZZZZZZZZZZZ";

/** Adds an external Payroll provider in FR by System, Archived if `archived`. */
async function addPayrollProvider(name: string, archived = false) {
  const id = newId();
  await owner
    .insertInto("payrollProviders")
    .values({
      id,
      name,
      kind: "external",
      country: "FR",
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Archives the Payroll provider with `id`, as its Archive does. */
const archivePayrollProvider = (id: string) =>
  owner
    .updateTable("payrollProviders")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

afterEach(async () => {
  await owner
    .updateTable("payrollProviders")
    .set({ archived: false })
    .where("id", "like", "01KJ4M8Z2B3W5Q6R7T8V9PP%")
    .execute();
});

/**
 * Adds an Internal Legal Entity in DE run by `payrollProviderId`, with a
 * first Monthly Pay group that follows it, giving their ids.
 */
async function addLegalEntity(legalName: string, payrollProviderId: string) {
  const result = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "DE",
    region: null,
    registrationNumber: null,
    payrollProviderId,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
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

/** Adds `input` to the Legal Entity, expecting it added, giving its id. */
async function addPayGroup(legalEntityId: string, input: PayGroupInput) {
  const result = await data.addPayGroup(legalEntityId, input);
  if (!result.ok) throw new Error(result.failure);
  return result.value.id;
}

/** A Pay group's own Changes, newest first. */
async function payGroupChanges(id: string) {
  const { changes } = await readHistory(db, { record: "pay-group", id });
  return changes;
}

describe("a Pay group's own Payroll provider", () => {
  it("is none by default, following its Legal Entity's, recorded as legal-entity", async () => {
    const { id } = await addLegalEntity("Folgt GmbH", lohnwerk);

    const payGroupId = await addPayGroup(id, weekly);

    expect(await data.findPayGroup(id, payGroupId)).toMatchObject({
      payrollProviderId: null,
    });
    expect(await payGroupChanges(payGroupId)).toEqual([
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ payrollProviderId: "legal-entity" }),
      }),
    ]);
  });

  it("is stored when a Pay group names one, recorded by id", async () => {
    const { id } = await addLegalEntity("Eigen GmbH", lohnwerk);

    const payGroupId = await addPayGroup(id, {
      ...weekly,
      payrollProviderId: northgate,
    });

    expect(await data.findPayGroup(id, payGroupId)).toMatchObject({
      payrollProviderId: northgate,
    });
    expect((await payGroupChanges(payGroupId))[0]).toMatchObject({
      after: { payrollProviderId: northgate },
    });
  });

  it("is refused on Add when it's Archived or unknown, adding nothing", async () => {
    const { id } = await addLegalEntity("Abgelehnt GmbH", lohnwerk);
    const archived = await addPayrollProvider("Fermé Paie", true);

    expect(
      await data.addPayGroup(id, { ...weekly, payrollProviderId: archived }),
    ).toEqual({ ok: false, failure: "payrollProviderArchived" });
    expect(
      await data.addPayGroup(id, { ...weekly, payrollProviderId: unknown }),
    ).toEqual({ ok: false, failure: "payrollProviderUnavailable" });
    expect((await data.listPayGroups(id)).map(({ name }) => name)).toEqual([
      "Monthly",
    ]);
  });

  it("changes on Edit, in an Edited Change of only it, and back to following", async () => {
    const { id, monthly } = await addLegalEntity("Wechsel GmbH", lohnwerk);

    await data.editPayGroup(id, monthly, {
      ...monthlyPayGroup,
      payrollProviderId: northgate,
    });
    await data.editPayGroup(id, monthly, monthlyPayGroup);

    const [following, overriding] = await payGroupChanges(monthly);
    expect(overriding).toMatchObject({
      kind: "edited",
      version: 2,
      before: { payrollProviderId: "legal-entity" },
      after: { payrollProviderId: northgate },
    });
    expect(Object.keys(overriding!.after)).toEqual(["payrollProviderId"]);
    expect(following).toMatchObject({
      kind: "edited",
      version: 3,
      before: { payrollProviderId: northgate },
      after: { payrollProviderId: "legal-entity" },
    });
  });

  it("is kept on Edit when it's been Archived, if it's unchanged", async () => {
    const { id } = await addLegalEntity("Behalten GmbH", lohnwerk);
    const payGroupId = await addPayGroup(id, {
      ...weekly,
      payrollProviderId: northgate,
    });
    await archivePayrollProvider(northgate);

    const edited = await data.editPayGroup(id, payGroupId, {
      ...weekly,
      name: "Weekly hourly",
      payrollProviderId: northgate,
    });

    expect(edited).toMatchObject({
      ok: true,
      value: { name: "Weekly hourly", payrollProviderId: northgate },
    });
  });

  it("is refused on Edit when newly chosen and Archived or unknown, changing nothing", async () => {
    const { id, monthly } = await addLegalEntity("Neu GmbH", lohnwerk);
    await archivePayrollProvider(northgate);

    expect(
      await data.editPayGroup(id, monthly, {
        ...monthlyPayGroup,
        name: "Renamed",
        payrollProviderId: northgate,
      }),
    ).toEqual({ ok: false, failure: "payrollProviderArchived" });
    expect(
      await data.editPayGroup(id, monthly, {
        ...monthlyPayGroup,
        payrollProviderId: unknown,
      }),
    ).toEqual({ ok: false, failure: "payrollProviderUnavailable" });
    expect(await data.findPayGroup(id, monthly)).toMatchObject({
      name: "Monthly",
      payrollProviderId: null,
    });
    expect(await payGroupChanges(monthly)).toHaveLength(1);
  });

  it("may be given to a Legal Entity's first Pay group, in its Added Change", async () => {
    const result = await data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Erste GmbH",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: lohnwerk,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: { ...monthlyPayGroup, payrollProviderId: northgate },
    });
    if (!result.ok) throw new Error(result.failure);

    const [payGroup] = await data.listPayGroups(result.value.id);
    expect(payGroup).toMatchObject({ payrollProviderId: northgate });
    expect((await payGroupChanges(payGroup!.id))[0]).toMatchObject({
      after: { payrollProviderId: northgate },
    });
  });

  it("refuses a Legal Entity whose first Pay group newly names an Archived or unknown one, saying it's the Pay group's, adding nothing", async () => {
    await archivePayrollProvider(northgate);
    const add = (legalName: string, payrollProviderId: string) =>
      data.addLegalEntity({
        belongsTo: "internal",
        legalName,
        country: "DE",
        region: null,
        registrationNumber: null,
        payrollProviderId: lohnwerk,
        operationsTeamId: ukPayrollTeam,
        firstPayGroup: { ...monthlyPayGroup, payrollProviderId },
      });

    expect(await add("Erste Archiviert GmbH", northgate)).toEqual({
      ok: false,
      failure: "payrollProviderArchived",
      of: "firstPayGroup",
    });
    expect(await add("Erste Unbekannt GmbH", unknown)).toEqual({
      ok: false,
      failure: "payrollProviderUnavailable",
      of: "firstPayGroup",
    });
    for (const legalName of ["Erste Archiviert", "Erste Unbekannt"]) {
      expect((await data.searchLegalEntities(legalName)).legalEntities).toEqual(
        [],
      );
    }
  });
});

describe("a Legal Entity's Payroll provider change", () => {
  it("writes one Change, on the Legal Entity, and none on its Pay groups", async () => {
    const { id, monthly } = await addLegalEntity("Einmal GmbH", lohnwerk);
    const overriding = await addPayGroup(id, {
      ...weekly,
      payrollProviderId: northgate,
    });

    await data.editLegalEntity(id, {
      legalName: "Einmal GmbH",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: northgate,
      operationsTeamId: ukPayrollTeam,
    });

    const { changes } = await data.listChanges(id);
    expect(changes.map(({ record, kind }) => [record, kind])).toEqual([
      ["legal-entity", "edited"],
      ["pay-group", "added"],
      ["pay-group", "added"],
      ["legal-entity", "added"],
    ]);
    expect(await data.findPayGroup(id, monthly)).toMatchObject({
      payrollProviderId: null,
    });
    expect(await data.findPayGroup(id, overriding)).toMatchObject({
      payrollProviderId: northgate,
    });
  });
});

describe("listPayrollProviderUsedBy's Pay groups", () => {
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

  it("lists each Legal Entity's open Pay groups it runs: those that follow it and those that name it", async () => {
    const payrollProvider = await addPayrollProvider("Suivi Paie");
    const other = await addPayrollProvider("Autre Paie");
    const { id, monthly } = await addLegalEntity("Suivi GmbH", payrollProvider);
    const named = await addPayGroup(id, {
      ...weekly,
      name: "Also named",
      payrollProviderId: payrollProvider,
    });
    await addPayGroup(id, {
      ...weekly,
      name: "Elsewhere",
      payrollProviderId: other,
    });

    expect(await data.listPayrollProviderUsedBy(payrollProvider)).toEqual({
      legalEntities: [
        {
          id,
          legalName: "Suivi GmbH",
          country: "DE",
          archived: false,
          payGroups: [
            { id: named, name: "Also named", archived: false, override: false },
            { id: monthly, name: "Monthly", archived: false, override: false },
          ],
        },
      ],
    });
  });

  it("moves a following Pay group with its Legal Entity's Payroll provider", async () => {
    const before = await addPayrollProvider("Avant Paie");
    const after = await addPayrollProvider("Après Paie");
    const { id, monthly } = await addLegalEntity("Umzug GmbH", before);

    await data.editLegalEntity(id, {
      legalName: "Umzug GmbH",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: after,
      operationsTeamId: ukPayrollTeam,
    });

    expect(await data.listPayrollProviderUsedBy(before)).toEqual({
      legalEntities: [],
    });
    expect((await data.listPayrollProviderUsedBy(after)).legalEntities).toEqual(
      [
        expect.objectContaining({
          id,
          payGroups: [
            { id: monthly, name: "Monthly", archived: false, override: false },
          ],
        }),
      ],
    );
  });

  it("lists the Legal Entities of open Pay groups that name it while their Legal Entity's is another, by legal name, those Pay groups marked as overrides", async () => {
    const payrollProvider = await addPayrollProvider("Exception Paie");
    const { id: zeta } = await addLegalEntity("Zeta Ausnahme GmbH", lohnwerk);
    const { id: alpha } = await addLegalEntity("Alpha Ausnahme GmbH", lohnwerk);
    const zetaWeekly = await addPayGroup(zeta, {
      ...weekly,
      payrollProviderId: payrollProvider,
    });
    const alphaWeekly = await addPayGroup(alpha, {
      ...weekly,
      payrollProviderId: payrollProvider,
    });

    expect(await data.listPayrollProviderUsedBy(payrollProvider)).toEqual({
      legalEntities: [
        {
          id: alpha,
          legalName: "Alpha Ausnahme GmbH",
          country: "DE",
          archived: false,
          payGroups: [
            {
              id: alphaWeekly,
              name: "Weekly",
              archived: false,
              override: true,
            },
          ],
        },
        {
          id: zeta,
          legalName: "Zeta Ausnahme GmbH",
          country: "DE",
          archived: false,
          payGroups: [
            { id: zetaWeekly, name: "Weekly", archived: false, override: true },
          ],
        },
      ],
    });
  });

  it("leaves Archived Legal Entities and Pay groups out unless asked for them", async () => {
    const payrollProvider = await addPayrollProvider("Archiv Paie");
    const { id, monthly } = await addLegalEntity(
      "Archiv GmbH",
      payrollProvider,
    );
    const closed = await addPayGroup(id, weekly);
    await archivePayGroup(closed);
    const { id: elsewhere } = await addLegalEntity("Woanders GmbH", lohnwerk);
    const override = await addPayGroup(elsewhere, {
      ...weekly,
      payrollProviderId: payrollProvider,
    });
    await archiveLegalEntity(elsewhere);

    expect(await data.listPayrollProviderUsedBy(payrollProvider)).toEqual({
      legalEntities: [
        expect.objectContaining({
          id,
          payGroups: [
            { id: monthly, name: "Monthly", archived: false, override: false },
          ],
        }),
      ],
    });
    expect(
      await data.listPayrollProviderUsedBy(payrollProvider, { archived: true }),
    ).toEqual({
      legalEntities: [
        expect.objectContaining({
          id,
          payGroups: [
            { id: monthly, name: "Monthly", archived: false, override: false },
            { id: closed, name: "Weekly", archived: true, override: false },
          ],
        }),
        expect.objectContaining({
          id: elsewhere,
          archived: true,
          payGroups: [
            { id: override, name: "Weekly", archived: false, override: true },
          ],
        }),
      ],
    });
  });
});
