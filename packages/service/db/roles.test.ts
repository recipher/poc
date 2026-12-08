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
});
