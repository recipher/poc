// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("files_app", () => {
  // As on every deploy, once the tables exist.
  beforeAll(() => grantAppRole(owner, "files", "files_app"));

  it("can't create a table of its own: only migrations change the schema", async () => {
    await expect(
      app.schema
        .createTable("stray")
        .addColumn("id", "text", (column) => column.primaryKey())
        .execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("can add to and change its tables, but delete from its outbox alone", async () => {
    const { rows } = await sql<{ table: string; deletes: boolean }>`
      select relname as table,
        has_table_privilege('files_app', oid, 'delete') as deletes
      from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'
        and relname not like 'kysely%'
        and has_table_privilege('files_app', oid, 'select')
        and has_table_privilege('files_app', oid, 'insert')
        and has_table_privilege('files_app', oid, 'update')
      order by relname
    `.execute(owner);

    expect(rows).toEqual([
      { table: "account_copies", deletes: false },
      { table: "file_requests", deletes: false },
      { table: "file_scans", deletes: false },
      { table: "legal_entity_copies", deletes: false },
      { table: "list_cache", deletes: false },
      { table: "operations_team_copies", deletes: false },
      { table: "outbox", deletes: true },
      { table: "pay_group_copies", deletes: false },
      { table: "payroll_provider_copies", deletes: false },
      { table: "people", deletes: false },
      { table: "transfer_files", deletes: false },
      { table: "transfer_openers", deletes: false },
      { table: "transfers", deletes: false },
      { table: "worker_copies", deletes: false },
    ]);
  });

  it.each(["history", "downloads"])("can only add to its %s", async (table) => {
    const { rows } = await sql<{
      inserts: boolean;
      updates: boolean;
      deletes: boolean;
    }>`
      select has_table_privilege('files_app', ${table}, 'insert') as inserts,
        has_table_privilege('files_app', ${table}, 'update') as updates,
        has_table_privilege('files_app', ${table}, 'delete') as deletes
    `.execute(owner);

    expect(rows).toEqual([{ inserts: true, updates: false, deletes: false }]);
  });
});
