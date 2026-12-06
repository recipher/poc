import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

const db = await testDb<DB>();

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createAccountData(db, author, memoryPublisher());

/** The Accounts on the page `searchAccounts` shows. */
const listed = async (...args: Parameters<typeof data.searchAccounts>) =>
  (await data.searchAccounts(...args)).accounts;

const names = (accounts: { name: string }[]) =>
  accounts.map((account) => account.name);

/** Adds an Account owned by `ownerEmail`, named `name`, returning its id. */
async function add(ownerEmail: string, name: string) {
  const input: AccountInput = {
    name,
    ownerEmail,
    plan: "Team",
    status: "Active",
    country: "GB",
    customerSince: "2026-02-02",
    seats: 5,
  };
  const added = await data.addAccount(input);
  return added.value.id;
}

describe("Account's data", () => {
  it("finds an Account by id, with today's fields and no audit columns", async () => {
    expect(await data.findAccount("01KH2DJ200SHCYE5YWRWCEN6CD")).toEqual({
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Construction",
      country: "GB",
      plan: "Enterprise",
      status: "Active",
      ownerEmail: "priyashah@recipher.co.uk",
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

  it("lists every Account by name, all on the first page, for a blank query", async () => {
    const everyone = names(seeded).sort();

    expect(names(await listed(""))).toEqual(everyone);
    expect(names(await listed("  "))).toEqual(everyone);
  });

  it("searches names for a substring, ignoring case, but not the old owner names", async () => {
    expect(names(await listed("ACME"))).toEqual(["Acme Construction"]);
    expect(names(await listed("MAINT"))).toEqual(["Evergreen Maintenance"]);
    // Each old owner name, as typed, matches neither a name nor an Owner
    // email, which drops the space.
    for (const { owner } of seeded) {
      expect(await listed(owner)).toEqual([]);
    }
  });

  it("lists nothing when nothing matches", async () => {
    expect(await listed("zzz")).toEqual([]);
    expect(await listed("%")).toEqual([]);
  });
});

// Paging adds Accounts, so it runs after the cases that count the seeded ones.
describe("paging Account's list", () => {
  it("shows the 8 seeded Accounts on one page, by name, with the page and how many", async () => {
    const first = await data.searchAccounts("", { page: 1 });
    expect(first.page).toBe(1);
    expect(first.pages).toBe(1);
    expect(names(first.accounts)).toEqual([
      "Acme Construction",
      "Brightside Homes",
      "Cobalt Facilities",
      "Dunmore Estates",
      "Evergreen Maintenance",
      "Fairway Lettings",
      "Granite & Co",
      "Harbour Property Group",
    ]);
  });

  it("starts at page 1, and shows the last page for one past the end", async () => {
    expect((await data.searchAccounts("")).page).toBe(1);
    const past = await data.searchAccounts("", { page: 9 });
    expect(past.page).toBe(1);
    expect(past.accounts).toHaveLength(8);
  });

  it("has one page when nothing matches", async () => {
    expect(await data.searchAccounts("zzz", { page: 3 })).toEqual({
      accounts: [],
      page: 1,
      pages: 1,
    });
  });

  it("has one page for exactly 10 matches, and two for 11", async () => {
    for (let i = 0; i < 10; i++)
      await add("sam.steeple@x.test", `Steeple ${i}`);

    const ten = await data.searchAccounts("steeple", { page: 2 });
    expect(ten.page).toBe(1);
    expect(ten.pages).toBe(1);
    expect(ten.accounts).toHaveLength(10);

    await add("sam.steeple@x.test", "Steeple 10");

    const eleven = await data.searchAccounts("steeple", { page: 2 });
    expect(eleven.page).toBe(2);
    expect(eleven.pages).toBe(2);
    expect(names(eleven.accounts)).toEqual(["Steeple 9"]);
  });

  it("pages Accounts of the same name in id order", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      ids.push(await add("chris.chimney@x.test", "Kestrel Lettings"));
    }

    const first = await data.searchAccounts("chimney", { page: 1 });
    const second = await data.searchAccounts("chimney", { page: 2 });
    expect([...first.accounts, ...second.accounts].map(({ id }) => id)).toEqual(
      [...ids].sort(),
    );
  });

  it("pages Archived Accounts apart from the rest", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      ids.push(await add("tess.thatcher@x.test", `Thatch ${i}`));
    }
    for (const id of ids.slice(0, 11)) await data.archiveAccount(id);

    const archived = await data.searchAccounts("thatch", {
      archived: true,
      page: 2,
    });
    expect(archived.pages).toBe(2);
    expect(names(archived.accounts)).toEqual(["Thatch 9"]);
    expect(archived.accounts.every((account) => account.archived)).toBe(true);

    const inUse = await data.searchAccounts("thatch", { page: 2 });
    expect(inUse).toMatchObject({ page: 1, pages: 1 });
    expect(names(inUse.accounts)).toEqual(["Thatch 11"]);
  });
});

// Adds Accounts, so it runs after the cases that count the seeded ones.
describe("searching by Owner email", () => {
  it("finds every Account an Owner email owns, by a substring, ignoring case", async () => {
    await add("Quinn.Rowe@x.test", "Quarry Lane");
    await add("quinn.rowe@x.test", "Rowan Yard");

    expect(names(await listed("QUINN.ROWE@"))).toEqual([
      "Quarry Lane",
      "Rowan Yard",
    ]);
  });
});
