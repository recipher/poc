// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("service_app", () => {
  it("connects to Service's database, but can't create tables, after the role step runs again", async () => {
    await grantAppRole(owner, "service", "service_app");

    const {
      rows: [{ user }],
    } = await sql<{ user: string }>`select current_user as user`.execute(app);
    expect(user).toBe("service_app");
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("writes and reads Page views, but never deletes one", async () => {
    const id = "00000000-0000-4000-8000-0000000000r1";
    await app
      .insertInto("pageViews")
      .values({
        id,
        revision: 1,
        sid: "sid-roles",
        userSub: "auth0|bob",
        impersonatorSub: null,
        app: "worker",
        location: "/workers",
        title: "Workers",
        via: "open",
        tab: "tab-1",
        time: "2026-12-20T10:00:00.000Z",
        received: "2026-12-20T10:00:01.000Z",
      })
      .execute();
    await app
      .updateTable("pageViews")
      .set({ revision: 2 })
      .where("id", "=", id)
      .execute();

    expect(
      await app
        .selectFrom("pageViews")
        .select("revision")
        .where("id", "=", id)
        .execute(),
    ).toEqual([{ revision: 2 }]);
    await expect(
      app.deleteFrom("pageViews").where("id", "=", id).execute(),
    ).rejects.toThrow(/permission denied/);
  });
});
