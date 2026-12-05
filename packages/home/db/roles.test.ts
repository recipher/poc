import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("home_app", () => {
  it("can read the dashboard, after the role step runs again", async () => {
    await grantAppRole(owner, "home", "home_app");

    expect(
      await app
        .selectFrom("week")
        .select("jobs")
        .where("day", "=", 3)
        .executeTakeFirst(),
    ).toEqual({ jobs: 71 });
    expect(
      await app.selectFrom("stats").select("label").execute(),
    ).toHaveLength(4);
    expect(
      await app.selectFrom("activity").select("id").execute(),
    ).toHaveLength(6);
  });

  it("can insert and update, but not delete or create tables", async () => {
    await app
      .updateTable("week")
      .set({ jobs: 0 })
      .where("day", "=", 3)
      .execute();
    expect(
      await app
        .selectFrom("week")
        .select("jobs")
        .where("day", "=", 3)
        .executeTakeFirst(),
    ).toEqual({ jobs: 0 });
    await app
      .insertInto("activity")
      .values({
        id: "01M90000000000000000000000",
        at: new Date(),
        text: "Something happened",
      })
      .execute();
    expect(
      await app.selectFrom("activity").select("id").execute(),
    ).toHaveLength(7);

    await expect(app.deleteFrom("week").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });
});
