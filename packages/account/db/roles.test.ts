import { grantAppRole, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

const newAccount = {
  id: "01KH00000000000000000000AA",
  name: "Juniper Builds",
  ownerEmail: "adabyrne@recipher.co.uk",
  country: "IE" as const,
  plan: "Team" as const,
  status: "Active" as const,
  customerSince: "2026-02-02",
  seats: 5,
  createdBy: SYSTEM,
  updatedBy: SYSTEM,
};

describe("account_app", () => {
  it("can read accounts, after the role step runs again", async () => {
    await grantAppRole(owner, "account", "account_app");

    const acme = await app
      .selectFrom("accounts")
      .select("ownerEmail")
      .where("name", "=", "Acme Construction")
      .executeTakeFirst();
    expect(acme).toEqual({ ownerEmail: "priyashah@recipher.co.uk" });
  });

  it("can insert and update accounts, but not delete them or create tables", async () => {
    await app.insertInto("accounts").values(newAccount).execute();
    await app
      .updateTable("accounts")
      .set({ name: "Juniper and Sons" })
      .where("id", "=", newAccount.id)
      .execute();
    expect(
      await app
        .selectFrom("accounts")
        .select("name")
        .where("id", "=", newAccount.id)
        .executeTakeFirst(),
    ).toEqual({ name: "Juniper and Sons" });

    await expect(app.deleteFrom("accounts").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("can add to the outbox and delete from it, once published", async () => {
    await grantAppRole(owner, "account", "account_app");
    const id = "01KH00000000000000000000EA";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.account",
        detailType: "Account added",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("can add to the History and read it, but never update or delete it, after the role step runs again", async () => {
    await grantAppRole(owner, "account", "account_app");
    const id = "01KH00000000000000000000HA";

    await app
      .insertInto("history")
      .values({
        id,
        recordKind: "account",
        recordId: newAccount.id,
        version: 9,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ seats: 5 }),
        after: JSON.stringify({ seats: 6 }),
      })
      .execute();
    expect(
      await app
        .selectFrom("history")
        .select(["kind", "after"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ kind: "edited", after: { seats: 6 } });

    await expect(
      app.updateTable("history").set({ kind: "added" }).execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(app.deleteFrom("history").execute()).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can add Notes and read them, but never change or remove one, after the role step runs again", async () => {
    await grantAppRole(owner, "account", "account_app");
    const id = "01KH00000000000000000000NA";
    const acme = await app
      .selectFrom("accounts")
      .select("id")
      .where("name", "=", "Acme Construction")
      .executeTakeFirstOrThrow();

    await app
      .insertInto("notes")
      .values({ id, accountId: acme.id, text: "Hello.", author: SYSTEM })
      .execute();
    expect(
      await app
        .selectFrom("notes")
        .select(["text", "author"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ text: "Hello.", author: SYSTEM });

    // Not even the owner, whose role may do anything else.
    for (const db of [app, owner]) {
      await expect(
        db.updateTable("notes").set({ text: "Changed." }).execute(),
      ).rejects.toThrow(/never be changed or removed/);
    }
    await expect(app.deleteFrom("notes").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(owner.deleteFrom("notes").execute()).rejects.toThrow(
      /never be changed or removed/,
    );
  });

  it("can keep its Copy of Holidays, but never delete from it, after the role step runs again", async () => {
    await grantAppRole(owner, "account", "account_app");

    await app
      .insertInto("holidayCountryYears")
      .values({ country: "GB", year: 2040, version: 1, holidays: "[]" })
      .execute();
    await app
      .updateTable("holidayCountryYears")
      .set({ version: 2 })
      .where("country", "=", "GB")
      .where("year", "=", 2040)
      .execute();
    expect(
      await app
        .selectFrom("holidayCountryYears")
        .select(["version", "holidays"])
        .where("country", "=", "GB")
        .where("year", "=", 2040)
        .executeTakeFirst(),
    ).toEqual({ version: 2, holidays: [] });

    await expect(
      app.deleteFrom("holidayCountryYears").execute(),
    ).rejects.toThrow(/permission denied/);
  });
  it("can add and delete an Account's Closures and Worked Holidays, after the role step runs again", async () => {
    await grantAppRole(owner, "account", "account_app");
    const accountId = "01KH00000000000000000000AA";

    await app
      .insertInto("accountClosures")
      .values({ accountId, date: "2026-12-24", name: null, createdBy: SYSTEM })
      .execute();
    await app
      .insertInto("accountWorkedHolidays")
      .values({ accountId, date: "2026-12-28", createdBy: SYSTEM })
      .execute();
    await app
      .deleteFrom("accountClosures")
      .where("accountId", "=", accountId)
      .execute();
    await app
      .deleteFrom("accountWorkedHolidays")
      .where("accountId", "=", accountId)
      .execute();

    expect(
      await app
        .selectFrom("accountClosures")
        .select("date")
        .where("accountId", "=", accountId)
        .execute(),
    ).toEqual([]);
  });
});
