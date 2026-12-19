import { memoryPublisher } from "@poc/events/server";
import { fakeAsker, fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it, vi } from "vitest";

import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

const db = await testDb<DB>();

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createAccountData(db, author, memoryPublisher(), fakeWriter());

/** `searchAccounts` of every Account, as an Administrator sees them. */
const searchAll = (
  query: string,
  options: Omit<Parameters<typeof data.searchAccounts>[1], "visible"> = {},
) => data.searchAccounts(query, { visible: "all", ...options });

/** The Accounts on the page `searchAll` shows. */
const listed = async (...args: Parameters<typeof searchAll>) =>
  (await searchAll(...args)).accounts;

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
    region: null,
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
      region: "GB-ENG",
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

  it("searches names for a substring, ignoring case", async () => {
    expect(names(await listed("ACME"))).toEqual(["Acme Construction"]);
    expect(names(await listed("MAINT"))).toEqual(["Evergreen Maintenance"]);
  });

  it("lists nothing when nothing matches", async () => {
    expect(await listed("zzz")).toEqual([]);
    expect(await listed("%")).toEqual([]);
  });
});

// Paging adds Accounts, so it runs after the cases that count the seeded ones.
describe("finding an Account as a User", () => {
  const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

  it("finds it with what they may do, from the BatchCheck that asks can_view", async () => {
    const asker = fakeAsker({ [`account:${acme}`]: ["can_view", "can_edit"] });
    const can = vi.spyOn(asker, "can");
    expect(
      await data.findAccountAs(asker, acme, ["can_edit", "can_archive"]),
    ).toEqual({
      ...(await data.findAccount(acme)),
      may: { can_edit: true, can_archive: false },
    });
    expect(can).toHaveBeenCalledOnce();
  });

  it("finds nothing if they may not view it, as for one there's none of", async () => {
    const none = "01KH00000000000000000000AA";
    const asker = fakeAsker({ [`account:${none}`]: ["can_view"] });
    expect(await data.findAccountAs(asker, acme, ["can_edit"])).toBeUndefined();
    expect(await data.findAccountAs(asker, none)).toBeUndefined();
  });
});

describe("paging Account's list", () => {
  it("shows the 8 seeded Accounts on one page, by name, with the page and how many", async () => {
    const first = await searchAll("", { page: 1 });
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
    expect((await searchAll("")).page).toBe(1);
    const past = await searchAll("", { page: 9 });
    expect(past.page).toBe(1);
    expect(past.accounts).toHaveLength(8);
  });

  it("has one page when nothing matches", async () => {
    expect(await searchAll("zzz", { page: 3 })).toEqual({
      accounts: [],
      page: 1,
      pages: 1,
      total: 0,
    });
  });

  it("has one page for exactly 10 matches, and two for 11", async () => {
    for (let i = 0; i < 10; i++)
      await add("sam.steeple@x.test", `Steeple ${i}`);

    const ten = await searchAll("steeple", { page: 2 });
    expect(ten.page).toBe(1);
    expect(ten.pages).toBe(1);
    expect(ten.accounts).toHaveLength(10);

    await add("sam.steeple@x.test", "Steeple 10");

    const eleven = await searchAll("steeple", { page: 2 });
    expect(eleven.page).toBe(2);
    expect(eleven.pages).toBe(2);
    expect(names(eleven.accounts)).toEqual(["Steeple 9"]);
  });

  it("pages Accounts of the same name in id order", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      ids.push(await add("chris.chimney@x.test", "Kestrel Lettings"));
    }

    const first = await searchAll("chimney", { page: 1 });
    const second = await searchAll("chimney", { page: 2 });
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

    const archived = await searchAll("thatch", {
      archived: true,
      page: 2,
    });
    expect(archived.pages).toBe(2);
    expect(names(archived.accounts)).toEqual(["Thatch 9"]);
    expect(archived.accounts.every((account) => account.archived)).toBe(true);

    const inUse = await searchAll("thatch", { page: 2 });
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
