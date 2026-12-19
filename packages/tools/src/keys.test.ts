import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { FixtureDatabase } from "../test/fixture.ts";
import { callTool, defineTool } from "./index.ts";
import { recordIdOfKey, storeKey } from "./keys.ts";

const db = await testDb<FixtureDatabase>();

const alice = "auth0|alice";

/** Lends a book: a Tool that acts as an App with a database writes one. */
const lendBook = defineTool({
  name: "lend_book",
  description: "Lends a book.",
  kind: "acts",
  action: "Lend a book",
  input: z.object({ book: z.string() }),
  output: z.object({ loan: z.string() }),
  async propose({ book }) {
    return { summary: `${book}, for two weeks`, fingerprint: book };
  },
  async done(key, { userSub }: { userSub: string }) {
    const loan = await recordIdOfKey(db, { key, userSub, tool: "lend_book" });
    return loan === undefined ? undefined : { loan };
  },
  async do({ book }, { userSub }, key) {
    return db.transaction().execute(async (trx) => {
      const loan = newId();
      await trx.insertInto("loans").values({ id: loan, book }).execute();
      await storeKey(trx, { key, userSub, tool: "lend_book", recordId: loan });
      return { loan };
    });
  },
});

const lend = (key: string, book: string, userSub = alice) =>
  callTool(
    [lendBook],
    "lend_book",
    { book },
    { userSub },
    { step: "do", key, fingerprint: book },
  );

const loansOf = async (book: string) =>
  (await db.selectFrom("loans").select("id").where("book", "=", book).execute())
    .length;

describe("the keys table", () => {
  it("keeps the key with its User, its Tool, the record made and when", async () => {
    const key = newId();
    const lent = await lend(key, "Emma");

    const { loan } = (lent as { result: { loan: string } }).result;
    expect(
      await db
        .selectFrom("toolKeys")
        .selectAll()
        .where("key", "=", key)
        .execute(),
    ).toEqual([
      {
        key,
        userSub: alice,
        tool: "lend_book",
        recordId: loan,
        at: expect.any(Date),
      },
    ]);
  });

  it("answers a repeat with the same key what the first did, and does nothing", async () => {
    const key = newId();
    const first = await lend(key, "Persuasion");

    expect(await lend(key, "Persuasion")).toEqual(first);
    expect(await loansOf("Persuasion")).toBe(1);
  });

  it("does nothing for a key another User has used", async () => {
    const key = newId();
    await lend(key, "Sanditon");

    await expect(lend(key, "Sanditon", "auth0|bob")).rejects.toThrow();
    expect(await loansOf("Sanditon")).toBe(1);
  });

  it("does it once when two calls with one key race", async () => {
    const key = newId();
    const raced = await Promise.allSettled([
      lend(key, "Lady Susan"),
      lend(key, "Lady Susan"),
    ]);

    expect(await loansOf("Lady Susan")).toBe(1);
    const [done] = raced.flatMap((each) =>
      each.status === "fulfilled" ? [each.value] : [],
    );
    // Whichever lost, asking again answers what the winner did.
    expect(await lend(key, "Lady Susan")).toEqual(done);
  });

  it("can't be changed or deleted by the App once kept", async () => {
    const key = newId();
    await lend(key, "Evelina");

    await expect(
      db
        .updateTable("toolKeys")
        .set({ recordId: newId() })
        .where("key", "=", key)
        .execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.deleteFrom("toolKeys").where("key", "=", key).execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("loses the key with a write that rolls back", async () => {
    const key = newId();
    await expect(
      db.transaction().execute(async (trx) => {
        await storeKey(trx, {
          key,
          userSub: alice,
          tool: "lend_book",
          recordId: newId(),
        });
        throw new Error("The write failed");
      }),
    ).rejects.toThrow("The write failed");

    expect(
      await recordIdOfKey(db, { key, userSub: alice, tool: "lend_book" }),
    ).toBeUndefined();
  });
});
