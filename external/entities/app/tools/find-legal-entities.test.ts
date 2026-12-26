// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Grants } from "@poc/fga/testing";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { entitiesTool } from "../test/tools.ts";
import { acme, brightside, workerFixtures } from "../test/workers.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const { addPayGroup, addWorker } = workerFixtures(db, owner);

const brightsideInc = "01KJK1WYRTYSDK9DYGNKH26GH0";
const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";

/** A Payroll manager of Acme Construction, who may use Entities' Tools. */
const payrollManager: Grants = {
  "app:entities": ["can_view", "can_use_tools"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

interface Found {
  note?: string;
  total: number;
  page: number;
  pages: number;
  legalEntities: {
    id: string;
    legalName: string;
    link?: string;
    [field: string]: unknown;
  }[];
}

const { run, result: find } = entitiesTool<Found>(db, "find_legal_entities");

const names = (found: Found) =>
  found.legalEntities.map(({ legalName }) => legalName);

describe("find_legal_entities", () => {
  it("matches a legal name as text, ignoring case, with an exact total, its id, whom it belongs to and ready-made links", async () => {
    const found = await find({ query: "brightside homes" });
    expect(found.total).toBe(1);
    expect(found.legalEntities).toEqual([
      {
        id: brightsideInc,
        legalName: "Brightside Homes, Inc.",
        country: "US",
        region: null,
        registrationNumber: "84-1234567",
        archived: false,
        account: {
          id: brightside,
          name: "Brightside Homes",
          link: `/account/accounts/${brightside}/legal-entities`,
        },
        link: `/entities/entities/${brightsideInc}`,
      },
    ]);
  });

  it("finds every Legal Entity for no query, by legal name, and says it covers every one", async () => {
    const found = await find();
    expect(found).toMatchObject({
      note: "This covers every Legal Entity.",
      total: 12,
      page: 1,
      pages: 1,
    });
    expect(names(found).slice(0, 2)).toEqual([
      "Acme Construction Ireland Ltd",
      "Acme Construction Ltd",
    ]);
  });

  it("counts an Account's by its id, the Internal ones, and those in a Country, together with the rest", async () => {
    const ofAcme = await find({ account: acme });
    expect(ofAcme.total).toBe(3);
    expect(ofAcme.note).toBeUndefined();
    expect(names(await find({ account: acme, country: "IE" }))).toEqual([
      "Acme Construction Ireland Ltd",
    ]);
    const internal = await find({ account: "internal" });
    expect(names(internal)).toEqual(["Recipher B.V.", "Recipher Ltd"]);
    expect(internal.note).toBeUndefined();
    expect(internal.legalEntities[1]).toMatchObject({
      account: null,
      link: `/entities/entities/${recipherLtd}`,
    });
    expect((await find({ country: "GB", query: "acme" })).total).toBe(2);
  });

  it("returns nothing of Entities' setup: no Payroll provider and no Operations team", async () => {
    const found = await find({ query: "scotland" });
    expect(Object.keys(found.legalEntities[0]!).sort()).toEqual(
      [
        "account",
        "archived",
        "country",
        "id",
        "legalName",
        "link",
        "region",
        "registrationNumber",
      ].sort(),
    );
    expect(JSON.stringify(found)).not.toMatch(
      /payrollProvider|Northgate|operationsTeam|Scotland Payroll Team|updatedBy/,
    );
  });

  describe("as a Payroll manager of one Account", () => {
    it("finds only their Account's Legal Entities, as the list does, and says that may not be every one", async () => {
      const found = await find({}, { grants: payrollManager });
      expect(found.note).toBe(
        "This covers only the Legal Entities the User can see, which may not be every Legal Entity.",
      );
      expect(names(found)).toEqual([
        "Acme Construction Ireland Ltd",
        "Acme Construction Ltd",
        "Acme Construction (Scotland) Ltd",
      ]);
      expect(
        await find({ query: "brightside" }, { grants: payrollManager }),
      ).toMatchObject({ total: 0, legalEntities: [] });
    });

    it("counts their own Account's by its id, with no note", async () => {
      const found = await find({ account: acme }, { grants: payrollManager });
      expect(found.total).toBe(3);
      expect(found.note).toBeUndefined();
    });

    it("refuses another Account's as it would one that doesn't exist, never saying which", async () => {
      const others = await run(
        { account: brightside },
        { grants: payrollManager },
      );
      expect(others).toMatchObject({
        status: 200,
        refusal: { reason: "not_found" },
      });
      expect(
        await run({ account: newId() }, { grants: payrollManager }),
      ).toEqual(others);
    });

    it("refuses to count the Internal ones alone, which only an Administrator sees all of", async () => {
      expect(
        await run({ account: "internal" }, { grants: payrollManager }),
      ).toMatchObject({
        status: 200,
        refusal: {
          message: expect.stringContaining("Internal Legal Entity"),
        },
      });
    });

    it("finds an Internal one employing their Account's EOR workers, their Employer of record, with its link", async () => {
      const weekly = await addPayGroup(recipherLtd, "EOR weekly");
      await addWorker("Ada Lovelace", { payGroupId: weekly });
      const found = await find(
        { query: "recipher" },
        { grants: payrollManager },
      );
      expect(found.legalEntities).toMatchObject([
        {
          id: recipherLtd,
          account: null,
          link: `/entities/entities/${recipherLtd}`,
        },
      ]);
    });
  });

  it.each([
    ["a Payroll manager", { grants: payrollManager }],
    ["an Administrator", undefined],
  ])(
    "finds an Account's Employer of record by its id, as the list does, and says it doesn't belong to it, for %s",
    async (role, as) => {
      const monthly = await addPayGroup(recipherLtd, `EOR for ${role}`);
      await addWorker("Grace Hopper", { payGroupId: monthly });

      const found = await find({ account: acme }, as);

      expect(names(found)).toEqual([
        "Acme Construction Ireland Ltd",
        "Acme Construction Ltd",
        "Acme Construction (Scotland) Ltd",
        "Recipher Ltd",
      ]);
      expect(found.total).toBe(4);
      expect(found.legalEntities.at(-1)).toMatchObject({ account: null });
      expect(found.note).toMatch(/doesn't belong to the Account/);
      expect(found.note).toMatch(/Employer of record/);
    },
  );

  describe("Archived Legal Entities", () => {
    const dunmore = "01KJWTZN4WHJ1FT5QZZJDNVH6B";
    beforeAll(async () => {
      await owner
        .updateTable("legalEntities")
        .set({ archived: true })
        .where("id", "=", dunmore)
        .execute();
    });

    it("are left out unless asked for", async () => {
      expect((await find({ query: "Dunmore" })).total).toBe(0);
    });

    it("are the only ones found when asked for, as the list's Show archived does", async () => {
      const found = await find({ archived: true });
      expect(found.total).toBe(1);
      expect(found.legalEntities[0]).toMatchObject({
        id: dunmore,
        archived: true,
        link: `/entities/entities/${dunmore}`,
      });
    });
  });

  it("refuses fields that don't fit, for the model to correct", async () => {
    for (const input of [
      { page: 0 },
      { country: "Portugal" },
      { account: "Acme Construction" },
    ]) {
      expect(await run(input)).toMatchObject({
        status: 200,
        refusal: { reason: "invalid_input" },
      });
    }
  });

  it("answers 403 to a User who may not use Entities' Tools", async () => {
    expect(await run({}, { grants: {} })).toEqual({ status: 403 });
  });

  describe("a full page of Legal Entities with long names", () => {
    // As long as a legal name or registration number plausibly gets.
    const long = (start: string) => start.padEnd(80, " Featherstonehaugh");
    beforeAll(async () => {
      await owner
        .insertInto("legalEntities")
        .values(
          Array.from({ length: 26 }, (_, n) => ({
            id: newId(),
            legalName: long(`Zzz ${n}`),
            country: "GB" as const,
            region: "GB-SCT",
            registrationNumber: `${"9".repeat(30)}${n}`,
            accountId: acme,
            payrollProviderId: recipherPayroll,
            archived: false,
            createdBy: SYSTEM,
            updatedBy: SYSTEM,
          })),
        )
        .execute();
    });

    it("is under 16 KB, with 26-character ids, 25 rows and the exact total", async () => {
      const found = await find({ query: "Zzz" });
      expect(found.total).toBe(26);
      expect(found.pages).toBe(2);
      expect(found.legalEntities).toHaveLength(25);
      for (const legalEntity of found.legalEntities) {
        expect(legalEntity.id).toHaveLength(26);
        expect(legalEntity.legalName).toHaveLength(80);
      }
      expect(found.bytes).toBeGreaterThan(8 * 1024);
      expect(found.bytes).toBeLessThan(16 * 1024);
    });
  });
});
