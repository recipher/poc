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

// The cases add Legal Entities and Payroll providers, and Archive some, so
// they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";
const recipherPayrollNl = "01KJ4M8Z2B3W5Q6R7T8V9PP002";
const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";
const lohnwerk = "01KJ4M8Z2B3W5Q6R7T8V9PP005";
const unknown = "01KJZZZZZZZZZZZZZZZZZZZZZZ";

const liffey = "01KJ4M8Z2B3W5Q6R7T8V9PP004";

/** Acme Construction Ireland Ltd, which Liffey Payroll Bureau runs. */
const acmeIreland = "01KJ8S8JD20R3NM8C9GS2AZFK5";

/** Adds a Payroll provider by System, Archived if `archived`. */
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

/** Archives the Payroll provider with `id`, as its Archive will. */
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

/** Adds an Internal Legal Entity in DE run by `payrollProviderId`. */
const add = (legalName: string, payrollProviderId: string) =>
  data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "DE",
    registrationNumber: null,
    payrollProviderId,
    firstPayGroup: monthlyPayGroup,
  });

/** Adds one as `add` does, throwing if it's refused, giving its id. */
async function added(legalName: string, payrollProviderId: string) {
  const result = await add(legalName, payrollProviderId);
  if (!result.ok) throw new Error(result.failure);
  return result.value.id;
}

/** Edits the Legal Entity added as `added` does, to `payrollProviderId`. */
const editPayrollProvider = (
  id: string,
  legalName: string,
  payrollProviderId: string,
) =>
  data.editLegalEntity(id, {
    legalName,
    country: "DE",
    registrationNumber: null,
    payrollProviderId,
  });

/** The Legal Entity's own Changes, newest first. */
async function ownChanges(id: string) {
  const { changes } = await readHistory(db, { record: "legal-entity", id });
  return changes;
}

describe("a Legal Entity's Payroll provider", () => {
  it("is stored by Add, in the Legal Entity's Added Change by id, and shown by name", async () => {
    const id = await added("Lohn Eins GmbH", lohnwerk);

    expect(await data.findLegalEntity(id)).toMatchObject({
      payrollProvider: { id: lohnwerk, name: "Lohnwerk GmbH", archived: false },
    });
    expect(await ownChanges(id)).toEqual([
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ payrollProviderId: lohnwerk }),
      }),
    ]);
  });

  it("may be in another Country from the Legal Entity's", async () => {
    expect((await add("Anderswo GmbH", recipherPayrollNl)).ok).toBe(true);
  });

  it("is refused on Add when it's Archived, adding nothing", async () => {
    const archived = await addPayrollProvider("Closed Paie", true);

    expect(await add("Geschlossen GmbH", archived)).toEqual({
      ok: false,
      failure: "payrollProviderArchived",
    });
    expect(
      (await data.searchLegalEntities("Geschlossen GmbH")).legalEntities,
    ).toEqual([]);
  });

  it("is refused on Add when there's no such Payroll provider", async () => {
    expect(await add("Niemand GmbH", unknown)).toEqual({
      ok: false,
      failure: "payrollProviderUnavailable",
    });
  });

  it("changes on Edit, recorded in an Edited Change of only it", async () => {
    const id = await added("Wechsel GmbH", lohnwerk);

    const edited = await editPayrollProvider(id, "Wechsel GmbH", northgate);

    expect(edited).toMatchObject({
      ok: true,
      value: {
        payrollProvider: {
          id: northgate,
          name: "Northgate Payroll Services",
          archived: false,
        },
      },
    });
    expect((await ownChanges(id))[0]).toMatchObject({
      kind: "edited",
      version: 2,
      before: { payrollProviderId: lohnwerk },
      after: { payrollProviderId: northgate },
    });
  });

  it("is kept on Edit when it's been Archived, if it's unchanged", async () => {
    const id = await added("Behalten GmbH", lohnwerk);
    await archivePayrollProvider(lohnwerk);

    const edited = await editPayrollProvider(id, "Behalten AG", lohnwerk);

    expect(edited).toMatchObject({
      ok: true,
      value: {
        legalName: "Behalten AG",
        payrollProvider: { id: lohnwerk, archived: true },
      },
    });
  });

  it("is refused on Edit when newly chosen and Archived, changing nothing", async () => {
    const id = await added("Neu GmbH", lohnwerk);
    await archivePayrollProvider(northgate);

    expect(await editPayrollProvider(id, "Neu AG", northgate)).toEqual({
      ok: false,
      failure: "payrollProviderArchived",
    });
    expect(await data.findLegalEntity(id)).toMatchObject({
      legalName: "Neu GmbH",
      payrollProvider: { id: lohnwerk },
    });
    expect((await ownChanges(id)).map(({ kind }) => kind)).toEqual(["added"]);
  });

  it("is refused on Edit when newly chosen and unknown", async () => {
    const id = await added("Unbekannt GmbH", lohnwerk);

    expect(await editPayrollProvider(id, "Unbekannt GmbH", unknown)).toEqual({
      ok: false,
      failure: "payrollProviderUnavailable",
    });
  });

  it("is none for a Legal Entity added a deploy behind, until an Edit gives it one", async () => {
    const id = newId();
    await owner
      .insertInto("legalEntities")
      .values({
        id,
        legalName: "Ohne GmbH",
        country: "DE",
        registrationNumber: null,
        accountId: null,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    expect(await data.findLegalEntity(id)).toMatchObject({
      payrollProvider: null,
    });

    await editPayrollProvider(id, "Ohne GmbH", recipherPayroll);

    expect(await data.findLegalEntity(id)).toMatchObject({
      payrollProvider: { id: recipherPayroll },
    });
  });

  it("isn't announced: an Edit of only it writes its Change but announces nothing", async () => {
    const id = await added("Stumm GmbH", lohnwerk);
    const published = publisher.published.length;

    await editPayrollProvider(id, "Stumm GmbH", northgate);

    expect(publisher.published).toHaveLength(published);
    expect(await ownChanges(id)).toEqual([
      expect.objectContaining({
        kind: "edited",
        before: { payrollProviderId: lohnwerk },
        after: { payrollProviderId: northgate },
      }),
      expect.objectContaining({ kind: "added" }),
    ]);
  });

  it("isn't carried by the Legal Entity Event of an Edit that changes more", async () => {
    const id = await added("Laut GmbH", lohnwerk);

    await editPayrollProvider(id, "Laut AG", northgate);

    const event = publisher.published.at(-1)!;
    expect(event.detailType).toBe("Legal Entity changed");
    expect(Object.keys(event.detail.legalEntity).sort()).toEqual(
      [
        "id",
        "legalName",
        "country",
        "registrationNumber",
        "accountId",
        "archived",
        "version",
        "updatedAt",
        "updatedBy",
      ].sort(),
    );
  });

  it("leaves an Edit's Event's before to the fields it carries", async () => {
    const id = await added("Beide GmbH", lohnwerk);

    await editPayrollProvider(id, "Beide AG", northgate);

    expect(publisher.published.at(-1)!.detail.before).toEqual({
      legalName: "Beide GmbH",
    });
  });
});

describe("listPayrollProviders", () => {
  it("lists every Payroll provider, Archived ones too, by name", async () => {
    await archivePayrollProvider(lohnwerk);

    expect(
      (await data.listPayrollProviders()).filter(({ id }) =>
        id.startsWith("01KJ4M8Z2B3W5Q6R7T8V9PP"),
      ),
    ).toEqual([
      {
        id: liffey,
        name: "Liffey Payroll Bureau",
        kind: "external",
        country: "IE",
        archived: false,
      },
      {
        id: lohnwerk,
        name: "Lohnwerk GmbH",
        kind: "external",
        country: "DE",
        archived: true,
      },
      expect.objectContaining({ name: "Northgate Payroll Services" }),
      expect.objectContaining({ name: "Recipher Payroll" }),
      expect.objectContaining({ name: "Recipher Payroll NL" }),
    ]);
  });
});

describe("listPayrollProviderUsedBy", () => {
  /** Archives the Legal Entity with `id`. */
  const archive = (id: string) =>
    owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", id)
      .execute();

  it("lists the open Legal Entities it runs, by legal name, each linking by id", async () => {
    const payrollProvider = await addPayrollProvider("Used Paie");
    const zeta = await added("Zeta GmbH", payrollProvider);
    const alpha = await added("Alpha GmbH", payrollProvider);
    await added("Elsewhere GmbH", lohnwerk);

    expect(await data.listPayrollProviderUsedBy(payrollProvider)).toEqual({
      legalEntities: [
        expect.objectContaining({
          id: alpha,
          legalName: "Alpha GmbH",
          archived: false,
        }),
        expect.objectContaining({
          id: zeta,
          legalName: "Zeta GmbH",
          archived: false,
        }),
      ],
    });
  });

  it("leaves Archived ones out unless asked for them", async () => {
    const payrollProvider = await addPayrollProvider("Archive Paie");
    const open = await added("Offen GmbH", payrollProvider);
    const closed = await added("Archiviert GmbH", payrollProvider);
    await archive(closed);

    expect(await data.listPayrollProviderUsedBy(payrollProvider)).toEqual({
      legalEntities: [
        expect.objectContaining({
          id: open,
          legalName: "Offen GmbH",
          archived: false,
        }),
      ],
    });
    expect(
      await data.listPayrollProviderUsedBy(payrollProvider, { archived: true }),
    ).toEqual({
      legalEntities: [
        expect.objectContaining({
          id: closed,
          legalName: "Archiviert GmbH",
          archived: true,
        }),
        expect.objectContaining({
          id: open,
          legalName: "Offen GmbH",
          archived: false,
        }),
      ],
    });
  });

  it("lists nothing for one nothing uses, or an unknown or malformed id", async () => {
    expect(
      await data.listPayrollProviderUsedBy(
        await addPayrollProvider("Unused Paie"),
      ),
    ).toEqual({ legalEntities: [] });
    expect(await data.listPayrollProviderUsedBy("not-an-id")).toEqual({
      legalEntities: [],
    });
  });

  it("lists the seeded Legal Entities a seeded one runs", async () => {
    expect(
      (await data.listPayrollProviderUsedBy(liffey)).legalEntities,
    ).toEqual([
      {
        id: acmeIreland,
        legalName: "Acme Construction Ireland Ltd",
        country: "IE",
        archived: false,
        payGroups: [
          {
            id: "01KJ4M8Z2B3W5Q6R7T8V9PG007",
            name: "Weekly",
            archived: false,
            override: false,
          },
        ],
      },
    ]);
  });

  it("lists a seeded Pay group that names a seeded one under its Legal Entity, as an override", async () => {
    expect(
      (await data.listPayrollProviderUsedBy(recipherPayroll)).legalEntities,
    ).toContainEqual({
      id: "01KJNQKN5K5CZ3Z8HHS8STQ9GN",
      legalName: "Acme Construction Ltd",
      country: "GB",
      archived: false,
      payGroups: [
        {
          id: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
          name: "Fortnightly site staff",
          archived: false,
          override: true,
        },
      ],
    });
  });
});
