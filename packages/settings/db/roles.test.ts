// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("settings_app", () => {
  it("can record and update when a User last asked for a password link, but not delete it or create tables, after the role step runs again", async () => {
    await grantAppRole(owner, "settings", "settings_app");

    await app
      .insertInto("passwordLinks")
      .values({ userId: "auth0|ada", requestedAt: "2026-12-08T10:00:00Z" })
      .execute();
    await app
      .updateTable("passwordLinks")
      .set({ requestedAt: "2026-12-08T10:05:00Z" })
      .where("userId", "=", "auth0|ada")
      .execute();
    expect(await app.selectFrom("passwordLinks").selectAll().execute()).toEqual(
      [{ userId: "auth0|ada", requestedAt: new Date("2026-12-08T10:05:00Z") }],
    );

    await expect(app.deleteFrom("passwordLinks").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("can add to the outbox and delete from it, once published", async () => {
    await grantAppRole(owner, "settings", "settings_app");
    const id = "01KH00000000000000000000ES";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.settings",
        detailType: "Email changed",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });
});
