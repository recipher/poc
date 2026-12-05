import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../test/fixture.ts";
import { grantAppRole } from "./migrate.ts";
import { testDb } from "./testing/index.ts";

const owner = await testDb<FixtureDatabase>({ owner: true });
const app = await testDb<FixtureDatabase>();

describe("the role step", () => {
  it("can run again, and leaves <app>_app able only to read", async () => {
    await grantAppRole(owner, "fixture", "fixture_app");
    await grantAppRole(owner, "fixture", "fixture_app");

    expect(
      await app.selectFrom("things").select("name").orderBy("name").execute(),
    ).toEqual([{ name: "50% off_cuts\\" }, { name: "Spanner" }]);

    await expect(
      app
        .insertInto("things")
        .values({
          id: "3",
          name: "Saw",
          madeOn: "2026-01-01",
          madeAt: new Date(),
        })
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.updateTable("things").set({ name: "Hammer" }).execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(app.deleteFrom("things").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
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
