// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountTeamMemberOf, memberOf, ownerOf } from "../test/fga.ts";
import { accountToolsAs } from "../test/tools.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const brightside = seeded.find(({ name }) => name === "Brightside Homes")!;
const acme = seeded.find(({ name }) => name === "Acme Construction")!;

/** May use Account's Tools, as whoever may view Account may. */
const toolUser = { "app:account": ["can_use_tools"] };

interface Found {
  note?: string;
  total: number;
  page: number;
  pages: number;
  accounts: {
    id: string;
    name: string;
    link?: string;
    [field: string]: unknown;
  }[];
}

/** `find_accounts`' result for `input`, as `as` (an Administrator, unless given). */
async function find(
  input: Record<string, unknown> = {},
  as?: Parameters<typeof accountToolsAs>[1],
) {
  const ran = await accountToolsAs(db, as).run("find_accounts", input);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Found), bytes: ran.bytes };
}

const names = (found: Found) => found.accounts.map(({ name }) => name);

describe("find_accounts", () => {
  it("matches an Account's name as text, ignoring case, with an exact total, its id and a ready-made link to its page in the Shell", async () => {
    const found = await find({ query: "brightside homes" });
    expect(found.total).toBe(1);
    expect(found.accounts).toEqual([
      {
        id: brightside.id,
        name: "Brightside Homes",
        country: "US",
        plan: "Team",
        status: "Active",
        ownerEmail: "tomhughes@recipher.co.uk",
        archived: false,
        link: `/account/accounts/${brightside.id}`,
      },
    ]);
  });

  it("matches an Account's Owner's email as text", async () => {
    const found = await find({ query: "PriyaShah@" });
    expect(found.total).toBe(2);
    expect(names(found)).toEqual(["Acme Construction", "Granite & Co"]);
  });

  it("finds every Account for no query, by name, with the exact total", async () => {
    const found = await find();
    expect(found.total).toBe(8);
    expect(found.page).toBe(1);
    expect(found.pages).toBe(1);
    expect(names(found)).toEqual(seeded.map(({ name }) => name).sort());
  });

  it("counts by Country and by status, together with the rest", async () => {
    expect(names(await find({ country: "JP" }))).toEqual([
      "Evergreen Maintenance",
    ]);
    expect(await find({ status: "Active" })).toMatchObject({ total: 5 });
    expect(names(await find({ status: "Trial", query: "granite" }))).toEqual([
      "Granite & Co",
    ]);
    expect((await find({ status: "Churned", country: "JP" })).total).toBe(0);
  });

  it("says nothing when none matches but a total of none", async () => {
    expect(await find({ query: "no such account" })).toMatchObject({
      total: 0,
      accounts: [],
    });
  });

  it("returns no more of an Account than its id, name, Country, plan, status, Owner's email and whether it's Archived: nothing of who last changed it", async () => {
    const found = await find({ query: "brightside" });
    expect(Object.keys(found.accounts[0]).sort()).toEqual(
      [
        "archived",
        "country",
        "id",
        "link",
        "name",
        "ownerEmail",
        "plan",
        "status",
      ].sort(),
    );
    expect(JSON.stringify(found)).not.toMatch(
      /updatedBy|createdBy|customerSince|2021-06-30|seats/,
    );
  });

  describe("as a User who sees only some Accounts", () => {
    it("finds only the Accounts FGA lets an Account Owner see, as Account's list does, each with its link", async () => {
      const found = await find(
        {},
        { grants: { ...ownerOf(brightside.id), ...toolUser } },
      );
      expect(found.total).toBe(1);
      expect(found.accounts).toMatchObject([
        { id: brightside.id, link: `/account/accounts/${brightside.id}` },
      ]);
    });

    it("finds an Account team member the Accounts their teams cover, and no others", async () => {
      const found = await find(
        {},
        {
          grants: {
            ...accountTeamMemberOf(acme.id, brightside.id),
            ...toolUser,
          },
        },
      );
      expect(found.total).toBe(2);
      expect(found.accounts.map(({ id }) => id)).toEqual([
        acme.id,
        brightside.id,
      ]);
    });

    it("finds an Account member of another Account none by this one's name", async () => {
      expect(
        await find(
          { query: "Brightside Homes" },
          { grants: { ...memberOf(acme.id), ...toolUser } },
        ),
      ).toMatchObject({ total: 0, accounts: [] });
    });

    it("finds a User with no Accounts none", async () => {
      expect(await find({}, { grants: toolUser })).toMatchObject({
        total: 0,
        accounts: [],
      });
    });
  });

  describe("Archived Accounts", () => {
    const archived = seeded.find(({ name }) => name === "Fairway Lettings")!;
    beforeAll(async () => {
      await owner
        .updateTable("accounts")
        .set({ archived: true })
        .where("id", "=", archived.id)
        .execute();
    });

    it("are left out unless asked for", async () => {
      expect((await find({ query: "Fairway" })).total).toBe(0);
      expect((await find()).total).toBe(7);
    });

    it("are the only ones found when asked for, as the list's Show archived does", async () => {
      const found = await find({ archived: true });
      expect(found.total).toBe(1);
      expect(found.accounts[0]).toMatchObject({
        id: archived.id,
        archived: true,
        link: `/account/accounts/${archived.id}`,
      });
    });
  });

  it("refuses fields that don't fit, for the model to correct", async () => {
    for (const input of [
      { page: 0 },
      { country: "Japan" },
      { status: "Open" },
    ]) {
      expect(
        await accountToolsAs(db).run("find_accounts", input),
      ).toMatchObject({ status: 200, refusal: { reason: "invalid_input" } });
    }
  });

  it("answers 403 to a User who may not use Account's Tools", async () => {
    expect(
      await accountToolsAs(db, { grants: {} }).run("find_accounts", {}),
    ).toEqual({ status: 403 });
  });

  describe("a full page of Accounts with long names", () => {
    // As long as an Account's name or its Owner's email plausibly gets.
    const long = (start: string) => start.padEnd(80, " Featherstonehaugh");
    beforeAll(async () => {
      const template = await owner
        .selectFrom("accounts")
        .selectAll()
        .where("id", "=", brightside.id)
        .executeTakeFirstOrThrow();
      await owner
        .insertInto("accounts")
        .values(
          Array.from({ length: 26 }, (_, n) => ({
            ...template,
            id: newId(),
            name: long(`Zzz ${n}`),
            ownerEmail: `${"wolfeschlegelsteinhausenbergerdorff".repeat(2)}${n}@find-accounts.example.test`,
          })),
        )
        .execute();
    });

    it("is under 16 KB, with 26-character ids, 25 rows and the exact total", async () => {
      const found = await find({ query: "Zzz" });
      expect(found.total).toBe(26);
      expect(found.pages).toBe(2);
      expect(found.accounts).toHaveLength(25);
      for (const account of found.accounts) {
        expect(account.id).toHaveLength(26);
        expect(account.name).toHaveLength(80);
      }
      expect(found.bytes).toBeGreaterThan(8 * 1024);
      expect(found.bytes).toBeLessThan(16 * 1024);
    });
  });
});
