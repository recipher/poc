// @vitest-environment node
import { readdir } from "node:fs/promises";
import { migrate } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

const options = {
  app: "home",
  appPassword: appConnection("home").password,
  migrations,
};

/** Migrates down until `name` is the latest migration applied. */
async function downTo(name: string): Promise<void> {
  for (;;) {
    const { migration } = await migrate(owner, {
      ...options,
      direction: "down",
    });
    if (migration === name || migration === undefined) return;
  }
}

describe("expanding Home's Copies", () => {
  /** A Copy's row as the code a deploy behind writes it. */
  const old = {
    id: "01KH00000000000000000000X1",
    status: "Active",
    archived: false,
    version: 7,
  };

  it("keeps the rows the old code wrote, with nothing yet in the new columns, and still takes its writes", async () => {
    await downTo("2026120900_add_copies");
    for (const table of ["workerCopies", "accountCopies"] as const) {
      await owner.insertInto(table).values(old).execute();
    }

    await migrate(owner, options);
    // The old subscriber keeps writing until the new one takes over.
    for (const table of ["workerCopies", "accountCopies"] as const) {
      await app
        .insertInto(table)
        .values({ ...old, id: "01KH00000000000000000000X2" })
        .execute();
    }

    for (const id of [old.id, "01KH00000000000000000000X2"]) {
      expect(
        await owner
          .selectFrom("workerCopies")
          .selectAll()
          .where("id", "=", id)
          .executeTakeFirst(),
      ).toEqual({
        ...old,
        id,
        name: null,
        email: null,
        country: null,
        accountId: null,
        payGroupId: null,
        startDate: null,
        leavingDate: null,
      });
      expect(
        await owner
          .selectFrom("accountCopies")
          .selectAll()
          .where("id", "=", id)
          .executeTakeFirst(),
      ).toEqual({ ...old, id, name: null, ownerEmail: null, memberEmails: [] });
    }
  });

  it("indexes what Home looks its Copies up by", async () => {
    const { rows } = await sql<{ indexdef: string }>`
      select indexdef from pg_indexes
      where tablename like '%_copies' and indexdef not like '%UNIQUE%'
      order by indexdef`.execute(owner);

    expect(
      rows
        .map(({ indexdef }) =>
          indexdef.replace(/^.* ON public\.(\w+) USING btree /, "$1 "),
        )
        .sort(),
    ).toEqual([
      "legal_entity_copies (account_id)",
      "pay_group_copies (legal_entity_id)",
      "pay_run_copies (pay_group_id)",
      "pay_run_copies (status, pay_date)",
      "worker_copies (account_id)",
      "worker_copies (leaving_date)",
      "worker_copies (lower(email))",
      "worker_copies (start_date)",
    ]);
  });
});

describe("dropping the placeholder dashboard's tables", () => {
  const tables = async () =>
    (await owner.introspection.getTables()).map(({ name }) => name).sort();

  it("drops them with their rows, and leaves the Copies as they were", async () => {
    await downTo("2026122501_add_pay_run_copies_cycle_archived");
    expect(await tables()).toEqual(
      expect.arrayContaining(["activity", "stats", "week"]),
    );
    await sql`insert into stats values (3, 'Revenue', '£48,250', '')`.execute(
      owner,
    );
    await sql`insert into week values (1, 58)`.execute(owner);
    const workers = await owner
      .selectFrom("workerCopies")
      .selectAll()
      .execute();

    await migrate(owner, options);

    expect(await tables()).toEqual([
      "account_copies",
      "legal_entity_copies",
      "list_cache",
      "pay_group_copies",
      "pay_run_copies",
      "worker_copies",
    ]);
    expect(
      await owner.selectFrom("workerCopies").selectAll().execute(),
    ).toEqual(workers);
  });
});
