// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { both, ownerOf, workerSelf } from "../test/fga.ts";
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
  workers: {
    id: string;
    name: string;
    role: string;
    link?: string;
    [field: string]: unknown;
  }[];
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

    it("finds a User with no Workers none", async () => {
      expect(await find({}, { grants: toolUser })).toMatchObject({
        total: 0,
        workers: [],
      });
    });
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

    it("are the only ones found when asked for, as the list's Show archived does", async () => {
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
      expect(found.bytes).toBeGreaterThan(8 * 1024);
      expect(found.bytes).toBeLessThan(16 * 1024);
    });
  });
});
