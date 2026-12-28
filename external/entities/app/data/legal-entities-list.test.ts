// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// Some cases Archive Legal Entities and an Account, so the list gets its own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";
const harbour = "01KJRFX500SHZX7MWT5JRFK92V";
const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";

const names = (page: { legalEntities: { legalName: string }[] }) =>
  page.legalEntities.map(({ legalName }) => legalName);

describe("searchLegalEntities", () => {
  it("lists every Legal Entity in use by legal name, with whom it belongs to", async () => {
    const page = await data.searchLegalEntities("", { size: 100 });

    expect(page).toMatchObject({ page: 1, pages: 1 });
    // In the database's collation, which passes over punctuation.
    expect(names(page)).toEqual([
      "Acme Construction Ireland Ltd",
      "Acme Construction Ltd",
      "Acme Construction (Scotland) Ltd",
      "Brightside Homes, Inc.",
      "Dunmore Estates (Pty) Ltd",
      "Evergreen Maintenance K.K.",
      "Fairway Lettings Private Limited",
      "Granite & Co Pty Ltd",
      "Harbour Property Group Ltda.",
      "Harbour Property Group Portugal, Lda.",
      "Recipher B.V.",
      "Recipher Ltd",
    ]);
    expect(page.legalEntities[2]).toEqual({
      id: "01KJDNKQ5538NDAC7GTNTBF3TS",
      legalName: "Acme Construction (Scotland) Ltd",
      country: "GB",
      region: "GB-SCT",
      registrationNumber: "SC 123456",
      archived: false,
      belongsTo: { id: acme, name: "Acme Construction", archived: false },
      payrollProvider: {
        id: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
        name: "Northgate Payroll Services",
        archived: false,
      },
      operationsTeam: {
        id: "01KJ4M8Z2B3W5Q6R7T8V9TM002",
        name: "Scotland Payroll Team",
      },
      employerOfRecord: false,
    });
    expect(page.legalEntities.at(-1)).toMatchObject({
      legalName: "Recipher Ltd",
      belongsTo: null,
    });
  });

  it("searches legal names and registration numbers, ignoring case, and spaces in a number", async () => {
    expect(names(await data.searchLegalEntities("recipher"))).toEqual([
      "Recipher B.V.",
      "Recipher Ltd",
    ]);
    expect(names(await data.searchLegalEntities("509123456"))).toEqual([
      "Granite & Co Pty Ltd",
      "Harbour Property Group Portugal, Lda.",
    ]);
    expect(names(await data.searchLegalEntities("sc123456"))).toEqual([
      "Acme Construction (Scotland) Ltd",
    ]);
    expect(names(await data.searchLegalEntities("nothing like it"))).toEqual(
      [],
    );
  });

  it("filters to the Internal ones, or one Account's", async () => {
    expect(
      names(await data.searchLegalEntities("", { belongsTo: "internal" })),
    ).toEqual(["Recipher B.V.", "Recipher Ltd"]);
    expect(
      names(await data.searchLegalEntities("", { belongsTo: harbour })),
    ).toEqual([
      "Harbour Property Group Ltda.",
      "Harbour Property Group Portugal, Lda.",
    ]);
    expect(
      names(await data.searchLegalEntities("", { belongsTo: cobalt })),
    ).toEqual([]);
    expect(
      names(await data.searchLegalEntities("ireland", { belongsTo: acme })),
    ).toEqual(["Acme Construction Ireland Ltd"]);
  });

  it("pages, size to a page, showing the last page for one past the end", async () => {
    const second = await data.searchLegalEntities("", { page: 2, size: 5 });
    expect(second).toMatchObject({ page: 2, pages: 3 });
    expect(names(second)).toEqual([
      "Evergreen Maintenance K.K.",
      "Fairway Lettings Private Limited",
      "Granite & Co Pty Ltd",
      "Harbour Property Group Ltda.",
      "Harbour Property Group Portugal, Lda.",
    ]);

    const past = await data.searchLegalEntities("", { page: 9, size: 5 });
    expect(past).toMatchObject({ page: 3, pages: 3 });
    expect(names(past)).toEqual(["Recipher B.V.", "Recipher Ltd"]);
  });

  it("leaves Archived ones out, or with archived lists only them", async () => {
    const archived = await owner
      .insertInto("legalEntities")
      .values({
        id: newId(),
        legalName: "Recipher GmbH",
        country: "DE",
        registrationNumber: null,
        accountId: null,
        payrollProviderId: recipherPayroll,
        archived: true,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    try {
      expect(
        names(await data.searchLegalEntities("recipher", { size: 100 })),
      ).toEqual(["Recipher B.V.", "Recipher Ltd"]);
      expect(
        await data.searchLegalEntities("", { archived: true }),
      ).toMatchObject({
        legalEntities: [{ legalName: "Recipher GmbH", archived: true }],
        page: 1,
        pages: 1,
      });
    } finally {
      await owner
        .deleteFrom("legalEntities")
        .where("id", "=", archived.id)
        .execute();
    }
  });

  it("lists an Archived Account's Legal Entities when filtered to it", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", harbour)
      .execute();
    try {
      const page = await data.searchLegalEntities("", { belongsTo: harbour });
      expect(names(page)).toEqual([
        "Harbour Property Group Ltda.",
        "Harbour Property Group Portugal, Lda.",
      ]);
      expect(page.legalEntities[0]!.belongsTo).toEqual({
        id: harbour,
        name: "Harbour Property Group",
        archived: true,
      });
    } finally {
      await owner
        .updateTable("accountCopies")
        .set({ archived: false })
        .where("id", "=", harbour)
        .execute();
    }
  });
});

describe("listAccounts", () => {
  it("lists Entities' Copy of every Account by name, Archived ones included", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", cobalt)
      .execute();
    try {
      const accounts = await data.listAccounts();
      expect(accounts.map(({ name }) => name)).toEqual([
        "Acme Construction",
        "Brightside Homes",
        "Cobalt Facilities",
        "Dunmore Estates",
        "Evergreen Maintenance",
        "Fairway Lettings",
        "Granite & Co",
        "Harbour Property Group",
      ]);
      expect(accounts[2]).toEqual({
        id: cobalt,
        name: "Cobalt Facilities",
        archived: true,
      });
    } finally {
      await owner
        .updateTable("accountCopies")
        .set({ archived: false })
        .where("id", "=", cobalt)
        .execute();
    }
  });
});

describe("findLegalEntity", () => {
  it("finds one by its id, with whom it belongs to, its Payroll provider and its Operations team", async () => {
    expect(await data.findLegalEntity("01KJBT5WD57154QHX5BWPE3TJB")).toEqual({
      id: "01KJBT5WD57154QHX5BWPE3TJB",
      legalName: "Harbour Property Group Portugal, Lda.",
      country: "PT",
      region: null,
      registrationNumber: "509123456",
      archived: false,
      belongsTo: {
        id: harbour,
        name: "Harbour Property Group",
        archived: false,
      },
      payrollProvider: {
        id: "01KJ4M8Z2B3W5Q6R7T8V9PP001",
        name: "Recipher Payroll",
        archived: false,
      },
      operationsTeam: {
        id: "01KJ4M8Z2B3W5Q6R7T8V9TM004",
        name: "Portugal Payroll Team",
      },
    });
    expect(await data.findLegalEntity(recipherLtd)).toMatchObject({
      legalName: "Recipher Ltd",
      belongsTo: null,
    });
  });

  it("finds nothing for an unknown or malformed id", async () => {
    expect(await data.findLegalEntity(newId())).toBeUndefined();
    expect(await data.findLegalEntity("not-an-id")).toBeUndefined();
    expect(await data.findLegalEntity(undefined)).toBeUndefined();
  });
});

describe("searchLegalEntities, counted and by Country", () => {
  it("gives the exact total, however many a page holds", async () => {
    const page = await data.searchLegalEntities("", { size: 5 });
    expect(page.legalEntities).toHaveLength(5);
    expect(page.pages).toBeGreaterThan(1);
    const every = await data.searchLegalEntities("", { size: 100 });
    expect(page.total).toBe(every.legalEntities.length);
  });

  it("lists only those in a Country, with the other filters", async () => {
    expect(
      names(await data.searchLegalEntities("", { country: "PT" })),
    ).toEqual(["Harbour Property Group Portugal, Lda."]);
    expect(
      await data.searchLegalEntities("", {
        country: "PT",
        belongsTo: "internal",
      }),
    ).toMatchObject({ total: 0, legalEntities: [] });
  });
});
