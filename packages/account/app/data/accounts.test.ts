import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { accounts as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createAccountData } from "./accounts.server.ts";

const db = await testDb<DB>();

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createAccountData(db, author, memoryPublisher());

const names = (accounts: { name: string }[]) =>
  accounts.map((account) => account.name);

describe("Account's data", () => {
  it("finds an Account by id, with today's fields and no audit columns", async () => {
    expect(await data.findAccount("01KH2DJ200SHCYE5YWRWCEN6CD")).toEqual({
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Construction",
      country: "GB",
      plan: "Enterprise",
      status: "Active",
      owner: "Priya Shah",
      customerSince: "2020-02-11",
      seats: 120,
      archived: false,
    });
  });

  it("finds nothing for an unknown or missing id", async () => {
    expect(
      await data.findAccount("01KH00000000000000000000AA"),
    ).toBeUndefined();
    expect(await data.findAccount("nope")).toBeUndefined();
    expect(await data.findAccount(undefined)).toBeUndefined();
  });

  it("lists every Account by name for a blank query", async () => {
    const everyone = names(seeded).sort();

    expect(names(await data.searchAccounts(""))).toEqual(everyone);
    expect(names(await data.searchAccounts("  "))).toEqual(everyone);
  });

  it("searches names and owners for a substring, ignoring case", async () => {
    expect(names(await data.searchAccounts("ACME"))).toEqual([
      "Acme Construction",
    ]);
    expect(names(await data.searchAccounts("tanaka"))).toEqual([
      "Evergreen Maintenance",
    ]);
    // "Maintenance" and "Granite", and Daniel Moreau, owner of Harbour.
    expect(names(await data.searchAccounts("AN"))).toEqual([
      "Evergreen Maintenance",
      "Granite & Co",
      "Harbour Property Group",
    ]);
  });

  it("lists nothing when nothing matches", async () => {
    expect(await data.searchAccounts("zzz")).toEqual([]);
    expect(await data.searchAccounts("%")).toEqual([]);
  });
});
