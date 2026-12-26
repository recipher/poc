import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

describe("worker_copies and account_copies", () => {
  const copy = {
    id: "01KH00000000000000000000CA",
    status: "Active",
    archived: false,
    version: 3,
  };

  it.each(["workerCopies", "accountCopies"] as const)(
    "%s holds a record's id, status, archived and version",
    async (table) => {
      await owner.insertInto(table).values(copy).execute();

      expect(
        await owner
          .selectFrom(table)
          .selectAll()
          .where("id", "=", copy.id)
          .executeTakeFirst(),
      ).toMatchObject(copy);
    },
  );

  it.each(["workerCopies", "accountCopies"] as const)(
    "%s holds each record once",
    async (table) => {
      const id = "01KH00000000000000000000CB";
      await owner
        .insertInto(table)
        .values({ ...copy, id })
        .execute();

      await expect(
        owner
          .insertInto(table)
          .values({ ...copy, id })
          .execute(),
      ).rejects.toThrow(/duplicate key/);
    },
  );

  it.each(
    (["workerCopies", "accountCopies"] as const).flatMap((table) =>
      ["status", "archived", "version"].map((column) => [table, column]),
    ),
  )("%s never lets %s be null", async (table, column) => {
    await expect(
      owner
        .insertInto(table as "workerCopies")
        .values({ ...copy, id: "01KH00000000000000000000CC", [column]: null })
        .execute(),
    ).rejects.toThrow(/not-null constraint/);
  });
});
