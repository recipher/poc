// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("entities_app", () => {
  it("can read, insert into and update a table the owner creates later, but never delete from it", async () => {
    // A table as a later migration creates one, after the role step ran.
    await owner.schema
      .createTable("things")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .execute();

    await sql`insert into things (id, name) values ('1', 'Recipher Ltd')`.execute(
      app,
    );
    await sql`update things set name = 'Recipher B.V.' where id = '1'`.execute(
      app,
    );
    const { rows } = await sql<{
      name: string;
    }>`select name from things`.execute(app);
    expect(rows).toEqual([{ name: "Recipher B.V." }]);

    await expect(sql`delete from things`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can add to the outbox and delete from it, once published, after the role step runs again", async () => {
    await grantAppRole(owner, "entities", "entities_app");
    const id = "01KH00000000000000000000EA";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.entities",
        detailType: "Legal Entity added",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("can't delete Legal Entities, Payroll providers, its Copy of Accounts or its History", async () => {
    await grantAppRole(owner, "entities", "entities_app");

    for (const table of [
      "legalEntities",
      "payrollProviders",
      "accountCopies",
      "history",
    ] as const) {
      await expect(app.deleteFrom(table).execute()).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("can't create tables, after the role step runs again", async () => {
    await grantAppRole(owner, "entities", "entities_app");

    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });
});
