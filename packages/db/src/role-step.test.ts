import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../test/fixture.ts";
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

  it("lets <app>_app read tables the owner creates later", async () => {
    await owner.schema.createTable("later").addColumn("id", "text").execute();

    await expect(
      app
        .selectFrom("later" as "things")
        .selectAll()
        .execute(),
    ).resolves.toEqual([]);
  });
});
