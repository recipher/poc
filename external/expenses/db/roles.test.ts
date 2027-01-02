// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("expenses_app", () => {
  it("can read, insert into and update a table the owner creates later, but never delete from it", async () => {
    // A table as a later migration creates one, after the role step ran.
    await owner.schema
      .createTable("things")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .execute();

    await sql`insert into things (id, name) values ('1', 'Monthly')`.execute(
      app,
    );
    await sql`update things set name = 'Weekly' where id = '1'`.execute(app);
    const { rows } = await sql<{
      name: string;
    }>`select name from things`.execute(app);
    expect(rows).toEqual([{ name: "Weekly" }]);

    await expect(sql`delete from things`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can't create a table of its own: only migrations change the schema", async () => {
    await expect(
      app.schema
        .createTable("stray")
        .addColumn("id", "text", (column) => column.primaryKey())
        .execute(),
    ).rejects.toThrow(/permission denied/);
  });
});
