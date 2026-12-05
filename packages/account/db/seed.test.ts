import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { seed } from "./seed.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const acme = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
  owner: "Priya Shah",
  country: "GB",
  plan: "Enterprise",
  status: "Active",
  customerSince: "2020-02-11",
  seats: 120,
  archived: false,
  version: 1,
  createdAt: seededAt,
  createdBy: SYSTEM,
  updatedAt: seededAt,
  updatedBy: SYSTEM,
};

const everyone = () =>
  owner.selectFrom("accounts").selectAll().orderBy("id").execute();

describe("Account's seed", () => {
  it("holds today's Accounts, authored by System at 2026-01-01", async () => {
    const accounts = await everyone();

    expect(accounts).toHaveLength(8);
    expect(accounts[0]).toEqual(acme);
    expect(accounts.at(-1)).toMatchObject({
      id: "01KJRFX500SHZX7MWT5JRFK92V",
      name: "Harbour Property Group",
    });
    for (const account of accounts) {
      expect(account).toMatchObject({
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      });
    }
  });

  it("puts its 8 Accounts in 8 different countries", async () => {
    const accounts = await everyone();

    expect(accounts).toHaveLength(8);
    expect(new Set(accounts.map((account) => account.country)).size).toBe(8);
  });

  it("changes nothing when run again", async () => {
    const before = await everyone();

    await runSeed(owner, seed);

    expect(await everyone()).toEqual(before);
  });

  it("puts a changed seeded row back to the seed's values", async () => {
    await owner
      .updateTable("accounts")
      .set({
        name: "Acme Demolition",
        country: "FR",
        plan: "Free",
        seats: 0,
        updatedAt: new Date(),
        updatedBy: { id: "auth0|1", name: "Bob", email: "bob@example.com" },
      })
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("accounts")
        .selectAll()
        .where("id", "=", acme.id)
        .executeTakeFirst(),
    ).toEqual(acme);
  });
});
