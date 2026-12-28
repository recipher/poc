import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../test/fixture.ts";
import { createDb } from "./create-db.ts";
import { ownerConnection } from "./local/constants.ts";
import { grantDeleteRole } from "./delete-role.ts";
import { grantAppRole } from "./migrate.ts";
import { testDb } from "./testing/index.ts";

const owner = await testDb<FixtureDatabase>({ owner: true });
const app = await testDb<FixtureDatabase>();

describe("the role step", () => {
  it("can run again, and lets <app>_app read, insert and update but never delete", async () => {
    await grantAppRole(owner, "fixture", "fixture_app");
    await grantAppRole(owner, "fixture", "fixture_app");

    expect(
      await app.selectFrom("things").select("name").orderBy("name").execute(),
    ).toEqual([{ name: "50% off_cuts\\" }, { name: "Spanner" }]);

    await app
      .insertInto("things")
      .values({
        id: "3",
        name: "Saw",
        madeOn: "2026-01-01",
        madeAt: new Date(),
      })
      .execute();
    await app
      .updateTable("things")
      .set({ name: "Hammer" })
      .where("id", "=", "3")
      .execute();
    expect(
      await app
        .selectFrom("things")
        .select("name")
        .where("id", "=", "3")
        .executeTakeFirst(),
    ).toEqual({ name: "Hammer" });

    await expect(app.deleteFrom("things").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("lets <app>_app insert into and update tables the owner creates later, but not delete from them", async () => {
    await owner.schema
      .createTable("afterwards")
      .addColumn("id", "text")
      .execute();
    const afterwards = app.withTables<{ afterwards: { id: string } }>();

    await afterwards.insertInto("afterwards").values({ id: "1" }).execute();
    await afterwards.updateTable("afterwards").set({ id: "2" }).execute();
    expect(
      await afterwards.selectFrom("afterwards").selectAll().execute(),
    ).toEqual([{ id: "2" }]);
    await expect(afterwards.deleteFrom("afterwards").execute()).rejects.toThrow(
      /permission denied/,
    );
  });

  it("lets <app>_app delete from the outbox, the one table it may", async () => {
    await owner.schema.createTable("outbox").addColumn("id", "text").execute();
    await grantAppRole(owner, "fixture", "fixture_app");
    const outbox = app.withTables<{ outbox: { id: string } }>();

    await outbox.insertInto("outbox").values({ id: "1" }).execute();
    await outbox.deleteFrom("outbox").execute();

    expect(await outbox.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it.each([
    "history",
    "tool_keys",
    "downloads",
    "transfer_openers",
    "transfer_copy_answers",
    "transfer_copy_settlements",
  ])("lets <app>_app only add to and read its %s", async (name) => {
    await owner.schema.createTable(name).addColumn("id", "text").execute();
    await grantAppRole(owner, "fixture", "fixture_app");
    const table = sql.table(name);

    await sql`insert into ${table} values ('1')`.execute(app);

    await expect(
      sql`update ${table} set id = '2'`.execute(app),
    ).rejects.toThrow(/permission denied/);
    await expect(sql`delete from ${table}`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
    expect((await sql`select * from ${table}`.execute(app)).rows).toEqual([
      { id: "1" },
    ]);
  });

  it("lets <app>_app read tables the owner creates later", async () => {
    await owner.schema.createTable("later").addColumn("id", "text").execute();

    await expect(
      app
        .selectFrom("later" as "things")
        .selectAll()
        .execute(),
    ).resolves.toEqual([]);
  });

  it("survives many role steps at once, as concurrent test runs make", async () => {
    // Each resets `<app>_app`'s password, and two updates of one catalog row
    // at once fail with "tuple concurrently updated".
    const {
      rows: [{ database }],
    } = await sql<{
      database: string;
    }>`select current_database() as database`.execute(owner);
    const owners = Array.from({ length: 12 }, () =>
      createDb(ownerConnection("fixture", database), { max: 1 }),
    );
    try {
      await expect(
        Promise.all(
          owners.map((db) => grantAppRole(db, "fixture", "fixture_app")),
        ),
      ).resolves.toHaveLength(12);
    } finally {
      await Promise.all(owners.map((db) => db.destroy()));
    }
  });
});

describe("a delete role's step", () => {
  const role = "fixture_retention";

  it("lets it do what it lists for each table, once there is one, and nothing else", async () => {
    await owner.schema
      .createTable("notes")
      .addColumn("id", "text")
      .addColumn("words", "text")
      .addColumn("secret", "text")
      .execute();
    await owner.schema.createTable("posted").addColumn("id", "text").execute();
    await grantDeleteRole(
      owner,
      {
        role,
        tables: { notes: { select: ["id", "secret"], delete: true } },
      },
      role,
    );
    // Again, tighter: what it held before goes.
    await grantDeleteRole(
      owner,
      {
        role,
        tables: {
          things: { select: ["id"], delete: true },
          notes: { select: ["id"], update: ["words"], insert: true },
          posted: { insert: true },
          not_yet: { select: ["id"], delete: true },
        },
      },
      role,
    );
    const job = (await testDb<FixtureDatabase>({ role })).withTables<{
      notes: { id: string; words: string; secret: string };
      posted: { id: string };
    }>();

    await job
      .insertInto("notes")
      .values({ id: "1", words: "a", secret: "b" })
      .execute();
    await job.insertInto("posted").values({ id: "1" }).execute();
    await job
      .updateTable("notes")
      .set({ words: "c" })
      .where("id", "=", "1")
      .execute();
    await job.selectFrom("notes").select("id").forUpdate().execute();
    await job.deleteFrom("things").where("id", "=", "none").execute();

    for (const refused of [
      job.selectFrom("notes").select("secret"),
      job.selectFrom("posted").select("id"),
      job.updateTable("notes").set({ secret: "d" }),
      job.deleteFrom("notes"),
      job.selectFrom("things").select("name"),
      job.updateTable("things").set({ name: "e" }),
      job.insertInto("things").values({
        id: "9",
        name: "Saw",
        madeOn: "2026-01-01",
        madeAt: new Date(),
      }),
    ]) {
      await expect(refused.execute()).rejects.toThrow(/permission denied/);
    }
  });
});
