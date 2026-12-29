// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("holidays_app", () => {
  it("can read, insert into and update a table the owner creates later, but never delete from it", async () => {
    // A table as a later migration creates one, after the role step ran.
    await owner.schema
      .createTable("things")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .execute();

    await sql`insert into things (id, name) values ('1', 'Easter')`.execute(
      app,
    );
    await sql`update things set name = 'Easter Monday' where id = '1'`.execute(
      app,
    );
    const { rows } = await sql<{
      name: string;
    }>`select name from things`.execute(app);
    expect(rows).toEqual([{ name: "Easter Monday" }]);

    await expect(sql`delete from things`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can't create tables, after the role step runs again", async () => {
    await grantAppRole(owner, "holidays", "holidays_app");

    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("deletes from the outbox, as a drain does, but never a Country-year", async () => {
    await expect(sql`delete from outbox`.execute(app)).resolves.toBeDefined();
    await expect(sql`delete from country_years`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("never deletes a Holiday or a Working week, and only adds to History", async () => {
    await expect(sql`delete from working_weeks`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
    await expect(sql`delete from holidays`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      sql`update history set kind = 'edited'`.execute(app),
    ).rejects.toThrow(/permission denied/);
    await expect(sql`delete from history`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });
});
