import { grantAppRole } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

describe("home_app", () => {
  it("can read Home's Copies, after the role step runs again", async () => {
    await grantAppRole(owner, "home", "home_app");

    expect(
      await app.selectFrom("workerCopies").select("id").execute(),
    ).toHaveLength(69);
    expect(
      await app.selectFrom("accountCopies").select("id").execute(),
    ).toHaveLength(9);
  });

  it("can insert and update, but not delete or create tables", async () => {
    for (const table of ["workerCopies", "accountCopies"] as const) {
      const id = "01M90000000000000000000001";
      await app
        .insertInto(table)
        .values({ id, status: "Active", archived: false, version: 1 })
        .execute();
      await app
        .updateTable(table)
        .set({ archived: true, version: 2 })
        .where("id", "=", id)
        .execute();
      expect(
        await app
          .selectFrom(table)
          .select(["archived", "version"])
          .where("id", "=", id)
          .executeTakeFirst(),
      ).toEqual({ archived: true, version: 2 });
      await expect(app.deleteFrom(table).execute()).rejects.toThrow(
        /permission denied/,
      );
    }

    for (const table of [
      "legalEntityCopies",
      "payGroupCopies",
      "payRunCopies",
    ] as const) {
      const updated = await app
        .updateTable(table)
        .set({ version: 2 })
        .executeTakeFirst();
      expect(updated.numUpdatedRows).toBeGreaterThan(0n);
      await expect(app.deleteFrom(table).execute()).rejects.toThrow(
        /permission denied/,
      );
    }

    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });
});
