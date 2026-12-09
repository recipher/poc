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

  it("can record an Email change and move it on from pending, but not delete it", async () => {
    await grantAppRole(owner, "settings", "settings_app");
    const id = "01KH00000000000000000000EC";

    await app
      .insertInto("emailChanges")
      .values({
        id,
        userId: "auth0|roles",
        oldEmail: "roles@example.com",
        newEmail: "roles.new@example.com",
        tokenHash: "hash-roles",
        createdAt: "2026-12-08T10:00:00Z",
        expiresAt: "2026-12-09T10:00:00Z",
        state: "pending",
      })
      .execute();
    await app
      .updateTable("emailChanges")
      .set({ state: "cancelled" })
      .where("id", "=", id)
      .execute();

    expect(
      await app
        .selectFrom("emailChanges")
        .select("state")
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ state: "cancelled" });
    await expect(
      app.deleteFrom("emailChanges").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("can record an Email change with who asked for it, and read it back", async () => {
    await grantAppRole(owner, "settings", "settings_app");
    const id = "01KH00000000000000000000EA";
    const askedBy = {
      id: "auth0|alice",
      name: "Alice Martin",
      email: "alice@example.com",
    };

    await app
      .insertInto("emailChanges")
      .values({
        id,
        userId: "auth0|roles-asked",
        oldEmail: "asked@example.com",
        newEmail: "asked.new@example.com",
        tokenHash: "hash-roles-asked",
        createdAt: "2026-12-08T10:00:00Z",
        expiresAt: "2026-12-09T10:00:00Z",
        state: "pending",
        askedBy,
      })
      .execute();

    expect(
      await app
        .selectFrom("emailChanges")
        .select("askedBy")
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ askedBy });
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
