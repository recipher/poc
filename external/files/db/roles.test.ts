// @vitest-environment node
import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();
const retention = await testDb<DB>({ role: "files_retention" });
const erasure = await testDb<DB>({ role: "files_erasure" });

/** Every privilege `role` holds on any table or column of Files', by table. */
async function heldBy(role: string) {
  const { rows } = await sql<{ table: string; may: string }>`
    select relname as table, privilege || case
      when has_table_privilege(${role}, c.oid, privilege) then ''
      else ' ' || (
        select string_agg(attname, ', ' order by attname) from pg_attribute
        where attrelid = c.oid and attnum > 0 and not attisdropped
          and has_column_privilege(${role}, c.oid, attnum, privilege)
      ) end as may
    from pg_class c
      cross join unnest(array['select', 'insert', 'update']) as privilege
    where relnamespace = 'public'::regnamespace and relkind = 'r'
      and has_any_column_privilege(${role}, c.oid, privilege)
    union all
    select relname, privilege from pg_class c
      cross join unnest(array['delete', 'truncate']) as privilege
    where relnamespace = 'public'::regnamespace and relkind = 'r'
      and has_table_privilege(${role}, c.oid, privilege)
    order by 1, 2
  `.execute(owner);
  const held: Record<string, string[]> = {};
  for (const { table, may } of rows) (held[table] ??= []).push(may);
  return held;
}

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
      { table: "transfer_reports", deletes: false },
      { table: "transfers", deletes: false },
      { table: "worker_copies", deletes: false },
    ]);
  });

  it.each([
    ["history", "at"],
    ["downloads", "at"],
    ["transfer_openers", "email"],
    ["transfer_copy_answers", "at"],
    ["transfer_copy_settlements", "at"],
  ])("can only add to its %s", async (table, column) => {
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
    await expect(
      sql`delete from ${sql.table(table)}`.execute(app),
    ).rejects.toThrow(/permission denied/);
    await expect(
      sql`update ${sql.table(table)} set ${sql.ref(column)} = null`.execute(
        app,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("files_retention", () => {
  it("may do what ends a record, column by column, and nothing else", async () => {
    expect(await heldBy("files_retention")).toEqual({
      downloads: [
        "delete",
        "select at, browser, file_id, network_address",
        "update browser, network_address",
      ],
      file_requests: ["delete", "select closed_at, id"],
      file_scans: ["delete", "select storage_key"],
      history: ["delete", "insert", "select record_id, record_kind"],
      outbox: ["insert"],
      transfer_copy_answers: ["delete", "select transfer_id"],
      transfer_copy_settlements: ["delete", "select transfer_id"],
      transfer_files: ["delete", "select id, storage_key, transfer_id"],
      transfer_openers: ["delete", "select transfer_id"],
      transfer_reports: ["delete", "select transfer_id"],
      transfers: [
        "delete",
        "select expires_on, file_request_id, files_deleted_at, id, sent_at, status, version",
        "update files_deleted_at, message, status, version",
      ],
    });
  });

  it("can't read what was sent, change a Change, or say who downloaded what", async () => {
    for (const refused of [
      retention.selectFrom("transfers").select("title"),
      retention.selectFrom("transfers").select("message"),
      retention.selectFrom("transferFiles").select("name"),
      retention.selectFrom("downloads").select("userId"),
      retention.selectFrom("history").select("after"),
      retention.selectFrom("people").select("id"),
      retention.updateTable("history").set({ after: "{}" }),
      retention.updateTable("downloads").set({ userName: "Nobody" }),
      retention.updateTable("downloads").set({ at: new Date() }),
      retention.updateTable("transfers").set({ expiresOn: "2099-01-01" }),
      retention.deleteFrom("people"),
      retention.selectFrom("outbox").select("detail"),
      retention.deleteFrom("outbox"),
    ]) {
      await expect(refused.execute()).rejects.toThrow(/permission denied/);
    }
  });
});

describe("files_erasure", () => {
  it("may take away what an Erase does, column by column, and nothing else", async () => {
    expect(await heldBy("files_erasure")).toEqual({
      file_requests: [
        "select id, status, title, version",
        "update erase_reason, title, version",
      ],
      history: [
        "insert",
        "select after, before, id, record_id, record_kind",
        "update after, before",
      ],
      outbox: ["insert"],
      transfer_copy_answers: ["select transfer_id", "update note"],
      transfer_copy_settlements: ["select transfer_id", "update note"],
      transfer_files: ["select transfer_id", "update name, sha256"],
      transfer_reports: ["select transfer_id", "update answer_note, note"],
      transfers: [
        "select id, status, version",
        "update erase_reason, erased_from, message, misdelivery_note, recall_note, status, title, version",
      ],
    });
  });

  it("can't delete a record, say who made a Change or when, or read a message or a Download", async () => {
    for (const refused of [
      erasure.deleteFrom("transfers"),
      erasure.deleteFrom("history"),
      erasure.deleteFrom("downloads"),
      erasure.updateTable("history").set({ at: new Date() }),
      erasure.updateTable("history").set({ author: "{}" }),
      erasure.updateTable("downloads").set({ userName: "Nobody" }),
      erasure.updateTable("fileRequests").set({ status: "open" }),
      erasure.updateTable("transfers").set({ expiresOn: "2099-01-01" }),
      erasure.selectFrom("transfers").select("message"),
      erasure.selectFrom("transferFiles").select("name"),
      erasure.selectFrom("downloads").select("userId"),
      erasure.selectFrom("people").select("id"),
      erasure.selectFrom("outbox").select("detail"),
    ]) {
      await expect(refused.execute()).rejects.toThrow(/permission denied/);
    }
  });
});
