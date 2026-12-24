// @vitest-environment node
import { grantAppRole, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("track_app", () => {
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

  it("can add to and change its Copies, Pay runs and Milestones but never delete them, and only add to its History", async () => {
    await grantAppRole(owner, "track", "track_app");

    const { rows } = await sql<{
      table: string;
      deletes: boolean;
      inserts: boolean;
      updates: boolean;
    }>`
      select t as table,
        has_table_privilege('track_app', t, 'delete') as deletes,
        has_table_privilege('track_app', t, 'insert') as inserts,
        has_table_privilege('track_app', t, 'update') as updates
      from unnest(array['account_copies', 'legal_entity_copies', 'pay_group_copies', 'pay_runs', 'pay_run_milestones', 'supplementary_cycle_copies', 'off_cycle_copies', 'history']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      { table: "account_copies", deletes: false, inserts: true, updates: true },
      { table: "history", deletes: false, inserts: true, updates: false },
      {
        table: "legal_entity_copies",
        deletes: false,
        inserts: true,
        updates: true,
      },
      {
        table: "off_cycle_copies",
        deletes: false,
        inserts: true,
        updates: true,
      },
      {
        table: "pay_group_copies",
        deletes: false,
        inserts: true,
        updates: true,
      },
      {
        table: "pay_run_milestones",
        deletes: false,
        inserts: true,
        updates: true,
      },
      { table: "pay_runs", deletes: false, inserts: true, updates: true },
      {
        table: "supplementary_cycle_copies",
        deletes: false,
        inserts: true,
        updates: true,
      },
    ]);
  });

  it("can add Notes and read them, but never change or remove one, after the role step runs again", async () => {
    await grantAppRole(owner, "track", "track_app");
    const payRunId = "01KH00000000000000000000PR";
    const noteId = "01KH00000000000000000000NT";

    await app
      .insertInto("payRuns")
      .values({
        id: payRunId,
        cycleKind: "regular",
        payGroupId: "01KH00000000000000000000PG",
        periodFirstDay: "2026-01-01",
        periodLastDay: "2026-01-31",
        payDate: "2026-01-31",
        scheduleId: "01KH00000000000000000000SC",
        scheduleNumber: 1,
      })
      .execute();

    await app
      .insertInto("payRunNotes")
      .values({ id: noteId, payRunId, text: "Hello.", author: SYSTEM })
      .execute();
    expect(
      await app
        .selectFrom("payRunNotes")
        .select(["text", "author"])
        .where("id", "=", noteId)
        .executeTakeFirst(),
    ).toEqual({ text: "Hello.", author: SYSTEM });

    // Not even the owner, whose role may do anything else, nor a 0-row update.
    for (const db of [app, owner]) {
      await expect(
        db
          .updateTable("payRunNotes")
          .set({ text: "Changed." })
          .where("id", "=", noteId)
          .execute(),
      ).rejects.toThrow(/never be changed or removed/);
      await expect(
        db
          .updateTable("payRunNotes")
          .set({ text: "Changed." })
          .where("id", "=", "01KH00000000000000000000ZZ")
          .execute(),
      ).rejects.toThrow(/never be changed or removed/);
    }
    await expect(
      app.deleteFrom("payRunNotes").where("id", "=", noteId).execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      owner.deleteFrom("payRunNotes").where("id", "=", noteId).execute(),
    ).rejects.toThrow(/never be changed or removed/);
  });

  it("can add to the outbox and delete from it, once published, after the role step runs again", async () => {
    await grantAppRole(owner, "track", "track_app");
    const id = "01KH00000000000000000000TR";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.track",
        detailType: "Pay run added",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("can add Superseded snapshots but never delete them", async () => {
    await grantAppRole(owner, "track", "track_app");

    const { rows } = await sql<{ deletes: boolean; inserts: boolean }>`
      select has_table_privilege('track_app', 'pay_run_versions', 'delete') as deletes,
        has_table_privilege('track_app', 'pay_run_versions', 'insert') as inserts
    `.execute(owner);
    expect(rows).toEqual([{ deletes: false, inserts: true }]);
  });

  it("can add to and change its Copies of Operations teams and Payroll providers but never delete them", async () => {
    await grantAppRole(owner, "track", "track_app");

    const { rows } = await sql<{
      table: string;
      deletes: boolean;
      inserts: boolean;
      updates: boolean;
    }>`
      select t as table,
        has_table_privilege('track_app', t, 'delete') as deletes,
        has_table_privilege('track_app', t, 'insert') as inserts,
        has_table_privilege('track_app', t, 'update') as updates
      from unnest(array['operations_team_copies', 'payroll_provider_copies']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      {
        table: "operations_team_copies",
        deletes: false,
        inserts: true,
        updates: true,
      },
      {
        table: "payroll_provider_copies",
        deletes: false,
        inserts: true,
        updates: true,
      },
    ]);
  });
  it("can add to and change its Copy of Workers and its cached lists but never delete them", async () => {
    await grantAppRole(owner, "track", "track_app");

    const { rows } = await sql<{
      table: string;
      deletes: boolean;
      inserts: boolean;
      updates: boolean;
    }>`
      select t as table,
        has_table_privilege('track_app', t, 'delete') as deletes,
        has_table_privilege('track_app', t, 'insert') as inserts,
        has_table_privilege('track_app', t, 'update') as updates
      from unnest(array['list_cache', 'worker_copies']) as t
      order by t
    `.execute(owner);
    expect(rows).toEqual([
      { table: "list_cache", deletes: false, inserts: true, updates: true },
      { table: "worker_copies", deletes: false, inserts: true, updates: true },
    ]);
  });
});
