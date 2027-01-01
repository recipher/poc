// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { resultLimitBytes } from "@poc/tools";
import { beforeAll, describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { both, hrTeamMemberOf, ownerOf, workerSelf } from "../test/fga.ts";
import { workerToolsAs } from "../test/tools.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const brightside = accounts.find(({ name }) => name === "Brightside Homes")!;
const brightsideWorkers = seeded.filter(
  (worker) => worker.accountId === brightside.id,
);
const kenji = seeded.find((worker) => worker.name === "Kenji Watanabe")!;

/** May use Worker's Tools, as whoever may view Worker may. */
const toolUser = { "app:worker": ["can_use_tools"] };

interface Found {
  note?: string;
  total: number;
  page: number;
  pages: number;
  countsTotal?: number;
  workers: {
    id: string;
    name: string;
    role: string;
    link?: string;
    [field: string]: unknown;
  }[];
  counts?: Record<string, unknown>[];
}

/** `find_workers`' result for `input`, as `as` (an Administrator, unless given). */
async function find(
  input: Record<string, unknown> = {},
  as?: Parameters<typeof workerToolsAs>[1],
) {
  const ran = await workerToolsAs(db, as).run("find_workers", input);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Found), bytes: ran.bytes };
}

describe("find_workers", () => {
  it("matches a Worker's name as text, ignoring case, with an exact total, their id and a ready-made link to their page in the Shell", async () => {
    const found = await find({ query: "kenji" });
    expect(found.total).toBe(1);
    expect(found.workers).toEqual([
      {
        id: kenji.id,
        name: "Kenji Watanabe",
        role: kenji.role,
        status: kenji.status,
        country: kenji.country,
        account: {
          id: kenji.accountId,
          name: accounts.find(({ id }) => id === kenji.accountId)!.name,
        },
        archived: false,
        link: `/worker/workers/${kenji.id}`,
      },
    ]);
  });

  it("matches a Worker's role as text", async () => {
    const supervisors = seeded.filter(({ role }) => role === "Site supervisor");
    const found = await find({ query: "site SUPER" });
    expect(found.total).toBe(supervisors.length);
    expect(found.workers.every(({ role }) => role === "Site supervisor")).toBe(
      true,
    );
  });

  it("finds every Worker for no query, at most 25 to a page, by name, with the exact total and the pages it fills", async () => {
    const found = await find();
    expect(found.total).toBe(seeded.length);
    expect(found.workers).toHaveLength(25);
    expect(found.page).toBe(1);
    expect(found.pages).toBe(Math.ceil(seeded.length / 25));
    const names = found.workers.map(({ name }) => name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const last = await find({ page: found.pages });
    expect(last.workers).toHaveLength(seeded.length - 25 * (found.pages - 1));
  });

  it("says nothing when nobody matches but a total of none", async () => {
    expect(await find({ query: "no such worker" })).toMatchObject({
      total: 0,
      workers: [],
    });
  });

  it("returns nothing the list doesn't show: no email, location, dates or Pay group, nor who last changed a Worker", async () => {
    const found = await find({ query: "kenji" });
    expect(Object.keys(found.workers[0]).sort()).toEqual(
      [
        "account",
        "archived",
        "country",
        "id",
        "link",
        "name",
        "role",
        "status",
      ].sort(),
    );
    expect(JSON.stringify(found)).not.toMatch(
      /recipher\.co\.uk|updatedBy|createdBy|startDate|2027-03-31/,
    );
  });

  describe("as a User who sees only some Workers", () => {
    it("finds only the Workers FGA lets an Account Owner see, as Worker's list does", async () => {
      const found = await find(
        {},
        { grants: both(ownerOf([brightside.id]), toolUser) },
      );
      expect(found.total).toBe(brightsideWorkers.length);
      expect(found.workers.map(({ id }) => id).sort()).toEqual(
        brightsideWorkers.map(({ id }) => id).sort(),
      );
      expect(found.workers.every(({ link }) => link !== undefined)).toBe(true);
    });

    it("finds a Worker only themself", async () => {
      const themself = { grants: both(workerSelf(kenji.id), toolUser) };
      expect((await find({}, themself)).workers.map(({ id }) => id)).toEqual([
        kenji.id,
      ]);
      expect((await find({ query: "site supervisor" }, themself)).total).toBe(
        0,
      );
    });

    it("finds an HR team member the Workers their teams cover, Unallocated ones included, and says they may not be all", async () => {
      const covered = seeded.filter(({ country }) => country === "GB");
      const unallocated = covered.filter(({ accountId }) => !accountId);
      const member = { grants: both(hrTeamMemberOf(["GB"]), toolUser) };

      const found = await find({}, member);
      expect(found.workers.map(({ id }) => id).sort()).toEqual(
        covered.map(({ id }) => id).sort(),
      );
      expect(found.note).toBe(
        "This covers only the Workers the User can see, which may not be every Worker.",
      );
      expect((await find({ country: "JP" }, member)).total).toBe(0);
      expect(unallocated.length).toBeGreaterThan(0);
      expect(
        (await find({ account: "unallocated" }, member)).workers.map(
          ({ id }) => id,
        ),
      ).toEqual(unallocated.map(({ id }) => id));
    });

    it("finds a User with no Workers none", async () => {
      expect(await find({}, { grants: toolUser })).toMatchObject({
        total: 0,
        workers: [],
      });
    });
  });

  describe("filtered", () => {
    const unallocated = seeded.filter(({ accountId }) => accountId === null);

    it("counts an Account's Workers by the Account's id: Brightside Homes' 6", async () => {
      const found = await find({ account: brightside.id });
      expect(found.total).toBe(6);
      expect(found.workers.map(({ id }) => id).sort()).toEqual(
        brightsideWorkers.map(({ id }) => id).sort(),
      );
    });

    it("counts the Unallocated, the Workers with no Account", async () => {
      const found = await find({ account: "unallocated" });
      expect(found.total).toBe(9);
      expect(found.workers.map(({ id }) => id).sort()).toEqual(
        unallocated.map(({ id }) => id).sort(),
      );
      expect(found.workers.every(({ account }) => account === null)).toBe(true);
    });

    it("counts by Country and by status, together with the rest", async () => {
      expect((await find({ country: "IS" })).total).toBe(2);
      expect((await find({ status: "On leave" })).total).toBe(8);
      expect(
        (await find({ account: brightside.id, country: "JP" })).workers.map(
          ({ name }) => name,
        ),
      ).toEqual(["Kenji Watanabe"]);
      expect(
        (
          await find({
            account: "unallocated",
            country: "IS",
            status: "On leave",
          })
        ).workers.map(({ name }) => name),
      ).toEqual(["Jón Einarsson"]);
    });

    it("counts only the EOR workers when asked, as the list's EOR workers filter does", async () => {
      // An Internal Legal Entity pays Callum, who works for Brightside Homes.
      const callum = seeded.find(({ name }) => name === "Callum Reid")!;
      const [legalEntityId, payGroupId] = [newId(), newId()];
      await owner
        .insertInto("legalEntityCopies")
        .values({
          id: legalEntityId,
          legalName: "Find Internal Ltd",
          country: "GB",
          accountId: null,
          archived: false,
          version: 1,
        })
        .execute();
      await owner
        .insertInto("payGroupCopies")
        .values({
          id: payGroupId,
          legalEntityId,
          name: "Monthly",
          archived: false,
          version: 1,
        })
        .execute();
      await owner
        .updateTable("workers")
        .set({ payGroupId })
        .where("id", "=", callum.id)
        .execute();

      const found = await find({ eor: true });
      expect(found.total).toBe(1);
      expect(found.workers.map(({ name }) => name)).toEqual(["Callum Reid"]);
    });

    it("refuses a Country that isn't a two-letter code, and a status Worker doesn't have", async () => {
      for (const input of [{ country: "Japan" }, { status: "Off sick" }]) {
        expect(
          await workerToolsAs(db).run("find_workers", input),
        ).toMatchObject({ status: 200, refusal: { reason: "invalid_input" } });
      }
    });
  });

  describe("what a result covers", () => {
    const refusal = {
      status: 200,
      refusal: {
        reason: "refused",
        message: expect.stringMatching(
          /^The User can't see all of that Account's Workers/,
        ),
      },
    };

    it("is every Worker for an Administrator, said in its note", async () => {
      expect((await find()).note).toBe("This covers every Worker.");
    });

    it.each([
      { account: "unallocated" },
      { country: "JP" },
      { status: "Active" },
      { eor: true },
      { archived: true },
      { query: "kenji" },
    ])(
      "is every Worker that matches, never every Worker, for an Administrator who narrows it by %o",
      async (input) => {
        expect((await find(input)).note).toBe(
          "This covers every Worker that matches.",
        );
      },
    );

    it("is only the Workers the User can see for anyone else, said in its note", async () => {
      const found = await find(
        { country: "JP" },
        { grants: both(ownerOf([brightside.id]), toolUser) },
      );
      expect(found.total).toBe(1);
      expect(found.note).toBe(
        "This covers only the Workers the User can see, which may not be every Worker.",
      );
    });

    it("is the whole Account, with no note, for a User who may view the Account's Workers", async () => {
      const found = await find(
        { account: brightside.id },
        { grants: both(ownerOf([brightside.id]), toolUser) },
      );
      expect(found.total).toBe(6);
      expect(found.note).toBeUndefined();
    });

    it("refuses a Worker who sees only themself their Account's Workers, never counting 1 as the Account's", async () => {
      const themself = { grants: both(workerSelf(kenji.id), toolUser) };
      expect(
        await workerToolsAs(db, themself).run("find_workers", {
          account: brightside.id,
        }),
      ).toEqual(refusal);
    });

    it("refuses an Account that doesn't exist in the same words as one whose Workers the User may not see", async () => {
      const tom = { grants: both(ownerOf([brightside.id]), toolUser) };
      const acme = accounts.find(({ name }) => name === "Acme Construction")!;
      const hidden = await workerToolsAs(db, tom).run("find_workers", {
        account: acme.id,
      });
      expect(hidden).toEqual(refusal);
      expect(
        await workerToolsAs(db, tom).run("find_workers", {
          account: "01KZZZZZZZZZZZZZZZZZZZZZZZ",
        }),
      ).toEqual(hidden);
    });
  });

  describe("counting by Country, status or Account", () => {
    const account = (name: string) => {
      const { id } = accounts.find((each) => each.name === name)!;
      return { id, name };
    };

    it("counts every Worker by status, largest first, in place of the Workers themselves", async () => {
      const found = await find({ count_by: "status" });
      expect(found).toMatchObject({
        note: "This covers every Worker.",
        total: 72,
        countsTotal: 3,
        page: 1,
        pages: 1,
        counts: [
          { status: "Active", count: 60 },
          { status: "On leave", count: 8 },
          { status: "Inactive", count: 4 },
        ],
      });
      expect(found).not.toHaveProperty("workers");
    });

    it("counts by Country, at most 25 counts a page as any list, with how many counts there are, ties by code", async () => {
      const found = await find({ count_by: "country" });
      expect(found.total).toBe(72);
      expect(found.countsTotal).toBe(41);
      expect(found.pages).toBe(2);
      expect(found.counts).toHaveLength(25);
      expect(
        (await find({ count_by: "country", page: 2 })).counts,
      ).toHaveLength(16);
      expect(found.counts!.slice(0, 6)).toEqual([
        { country: "GB", count: 6 },
        { country: "US", count: 6 },
        { country: "GT", count: 3 },
        { country: "HN", count: 3 },
        { country: "KR", count: 3 },
        { country: "SB", count: 3 },
      ]);
    });

    it("counts by Account, each with its id and name, the Unallocated as no Account", async () => {
      const found = await find({ count_by: "account" });
      expect(found.total).toBe(72);
      expect(found.counts).toEqual([
        { account: account("Cobalt Facilities"), count: 14 },
        { account: account("Evergreen Maintenance"), count: 10 },
        { account: null, count: 9 },
        { account: account("Acme Construction"), count: 7 },
        { account: account("Dunmore Estates"), count: 7 },
        { account: account("Harbour Property Group"), count: 7 },
        { account: account("Brightside Homes"), count: 6 },
        { account: account("Fairway Lettings"), count: 6 },
        { account: account("Granite & Co"), count: 6 },
      ]);
    });

    it("counts only what the query and the filters match", async () => {
      expect(
        await find({ account: brightside.id, count_by: "status" }),
      ).toMatchObject({
        total: 6,
        counts: [{ status: "Active", count: 6 }],
      });
      expect(
        await find({ status: "On leave", country: "IS", count_by: "account" }),
      ).toMatchObject({
        note: "This covers every Worker that matches.",
        total: 1,
        counts: [{ account: null, count: 1 }],
      });
      expect(await find({ query: "kenji", count_by: "country" })).toMatchObject(
        {
          note: "This covers every Worker that matches.",
          total: 1,
          counts: [{ country: "JP", count: 1 }],
        },
      );
      expect(
        await find({ query: "no such worker", count_by: "country" }),
      ).toMatchObject({ total: 0, counts: [] });
    });

    it("says its counts cover only the Workers the User can see, for anyone but an Administrator", async () => {
      const themself = { grants: both(workerSelf(kenji.id), toolUser) };
      expect(await find({ count_by: "country" }, themself)).toMatchObject({
        note: "This covers only the Workers the User can see, which may not be every Worker.",
        counts: [{ country: "JP", count: 1 }],
      });
    });

    describe("by Account, for anyone but an Administrator", () => {
      const leftOut =
        "This counts only the Accounts whose Workers the User can all see. The Workers of any other Account, and those with no Account, are left out and not counted.";

      it("never gives a Worker who sees only themself 1 as their Account's count: the Account is left out, and the note says so", async () => {
        const themself = { grants: both(workerSelf(kenji.id), toolUser) };
        const found = await find({ count_by: "account" }, themself);
        expect(found).toMatchObject({
          note: leftOut,
          total: 0,
          countsTotal: 0,
          counts: [],
        });
      });

      it("counts an Account whose Workers the User may all view, and leaves out one they see only a Worker of", async () => {
        const acme = seeded.find(
          ({ accountId }) => accountId === account("Acme Construction").id,
        )!;
        const tom = {
          grants: both(ownerOf([brightside.id]), workerSelf(acme.id), toolUser),
        };
        expect(await find({ count_by: "account" }, tom)).toMatchObject({
          note: leftOut,
          total: 6,
          countsTotal: 1,
          counts: [{ account: account("Brightside Homes"), count: 6 }],
        });
        // The Worker of Acme they see is still counted by anything else.
        expect((await find({ count_by: "status" }, tom)).total).toBe(7);
      });

      it("leaves out the Unallocated, whom only an Administrator sees all of", async () => {
        const tom = { grants: both(ownerOf([brightside.id]), toolUser) };
        expect(
          await find({ account: "unallocated", count_by: "account" }, tom),
        ).toMatchObject({ note: leftOut, total: 0, counts: [] });
      });
    });

    it("covers the whole Account, with no note, when filtered by one whose Workers the User may view, and is refused for any other", async () => {
      const tom = { grants: both(ownerOf([brightside.id]), toolUser) };
      const found = await find(
        { account: brightside.id, count_by: "country" },
        tom,
      );
      expect(found.total).toBe(6);
      expect(found.note).toBeUndefined();
      const themself = { grants: both(workerSelf(kenji.id), toolUser) };
      expect(
        await workerToolsAs(db, themself).run("find_workers", {
          account: brightside.id,
          count_by: "status",
        }),
      ).toMatchObject({ status: 200, refusal: { reason: "refused" } });
    });

    it("refuses to count by anything else", async () => {
      expect(
        await workerToolsAs(db).run("find_workers", { count_by: "role" }),
      ).toMatchObject({ status: 200, refusal: { reason: "invalid_input" } });
    });
  });

  it("refuses an Account's name in place of its id, for the model to correct", async () => {
    expect(
      await workerToolsAs(db).run("find_workers", {
        account: "Brightside Homes",
      }),
    ).toMatchObject({ status: 200, refusal: { reason: "invalid_input" } });
  });

  describe("Archived Workers", () => {
    const archived = seeded.find(({ name }) => name === "Sanne Visser")!;
    beforeAll(async () => {
      await owner
        .updateTable("workers")
        .set({ archived: true })
        .where("id", "=", archived.id)
        .execute();
    });

    it("are left out unless asked for", async () => {
      expect((await find({ query: "Sanne Visser" })).total).toBe(0);
      expect((await find()).total).toBe(seeded.length - 1);
    });

    it("are the only ones found when asked for, as the list's Show Archived does", async () => {
      const found = await find({ archived: true });
      expect(found.total).toBe(1);
      expect(found.workers[0]).toMatchObject({
        id: archived.id,
        archived: true,
        link: `/worker/workers/${archived.id}`,
      });
    });
  });

  it("refuses fields that don't fit, for the model to correct", async () => {
    const ran = await workerToolsAs(db).run("find_workers", { page: 0 });
    expect(ran).toMatchObject({
      status: 200,
      refusal: { reason: "invalid_input" },
    });
  });

  it("answers 403 to a User who may not use Worker's Tools", async () => {
    expect(
      await workerToolsAs(db, { grants: {} }).run("find_workers", {}),
    ).toEqual({ status: 403 });
  });

  describe("a full page of Workers with long names", () => {
    // As long as a name, a role or an Account's name plausibly gets.
    const long = (start: string) => start.padEnd(80, " Featherstonehaugh");
    const account = newId();
    beforeAll(async () => {
      await owner
        .insertInto("accountCopies")
        .values({
          id: account,
          name: long("Wolfeschlegelsteinhausenbergerdorff Homes"),
          country: "GB",
          archived: false,
          version: 1,
        })
        .execute();
      const template = await owner
        .selectFrom("workers")
        .selectAll()
        .where("id", "=", kenji.id)
        .executeTakeFirstOrThrow();
      await owner
        .insertInto("workers")
        .values(
          Array.from({ length: 26 }, (_, n) => ({
            ...template,
            id: newId(),
            name: long(`Zzz ${n}`),
            role: long("Senior assistant deputy"),
            email: `long${n}@find.test`,
            accountId: account,
            payGroupId: null,
          })),
        )
        .execute();
    });

    it("is under 16 KB, with 26-character ids, 25 rows and the exact total", async () => {
      const found = await find({ query: "Zzz" });
      expect(found.total).toBe(26);
      expect(found.workers).toHaveLength(25);
      for (const worker of found.workers) {
        expect(worker.id).toHaveLength(26);
        expect(worker.name).toHaveLength(80);
        expect(worker.role).toHaveLength(80);
      }
      expect(found.note).toBeDefined();
      expect(found.bytes).toBeGreaterThan(8 * 1024);
      expect(found.bytes).toBeLessThan(16 * 1024);
    });
  });

  describe("more Accounts with long names than a page of counts holds", () => {
    beforeAll(async () => {
      const template = await owner
        .selectFrom("workers")
        .selectAll()
        .where("id", "=", kenji.id)
        .executeTakeFirstOrThrow();
      const ids = Array.from({ length: 51 }, () => newId());
      await owner
        .insertInto("accountCopies")
        .values(
          ids.map((id, n) => ({
            id,
            name: `Counted ${n}`.padEnd(80, " Featherstonehaugh"),
            country: "GB" as const,
            archived: false,
            version: 1,
          })),
        )
        .execute();
      await owner
        .insertInto("workers")
        .values(
          ids.map((accountId, n) => ({
            ...template,
            id: newId(),
            name: `Counted worker ${n}`,
            email: `counted${n}@find.test`,
            accountId,
            payGroupId: null,
          })),
        )
        .execute();
    });

    it("is 25 counts a page, under 16 KB, with the exact totals and the pages they fill", async () => {
      const found = await find({
        query: "Counted worker",
        count_by: "account",
      });
      expect(found.total).toBe(51);
      expect(found.countsTotal).toBe(51);
      expect(found.counts).toHaveLength(25);
      expect(found.pages).toBe(3);
      expect(found.bytes).toBeGreaterThan(2 * 1024);
      expect(found.bytes).toBeLessThan(resultLimitBytes);
      const last = await find({
        query: "Counted worker",
        count_by: "account",
        page: 3,
      });
      expect(last.counts).toHaveLength(1);
      expect(last.page).toBe(3);
    });
  });
});
