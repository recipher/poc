import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Paging adds Accounts, so it gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createAccountData(db, user, memoryPublisher());

/** Adds an Account owned by `owner`, named `name`, returning its id. */
async function add(owner: string, name: string) {
  const input: AccountInput = {
    name,
    owner,
    plan: "Team",
    status: "Active",
    country: "GB",
    customerSince: "2026-02-02",
    seats: 5,
  };
  const added = await data.addAccount(input);
  return added.value.id;
}

const names = (accounts: { name: string }[]) =>
  accounts.map((account) => account.name);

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
    for (let i = 0; i < 10; i++) await add("Sam Steeple", `Steeple ${i}`);

    const ten = await data.searchAccounts("steeple", { page: 2 });
    expect(ten.page).toBe(1);
    expect(ten.pages).toBe(1);
    expect(ten.accounts).toHaveLength(10);

    await add("Sam Steeple", "Steeple 10");

    const eleven = await data.searchAccounts("steeple", { page: 2 });
    expect(eleven.page).toBe(2);
    expect(eleven.pages).toBe(2);
    expect(names(eleven.accounts)).toEqual(["Steeple 9"]);
  });

  it("pages Accounts of the same name in id order", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      ids.push(await add("Chris Chimney", "Kestrel Lettings"));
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
      ids.push(await add("Tess Thatcher", `Thatch ${i}`));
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
