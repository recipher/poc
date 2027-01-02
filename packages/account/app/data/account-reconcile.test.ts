// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { reconcileTuples } from "@poc/fga/server";
import { fakeTupleStore } from "@poc/fga/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { accounts } from "../../db/seeded-accounts.ts";
import { accountTuples } from "./account-tuples.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Its own database, so the tuple outbox and the Accounts here are this
// file's alone.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const acme = accounts.find((account) => account.name === "Acme Construction")!;

const platform = (id: string) => ({
  user: "platform:poc",
  relation: "platform",
  object: `account:${id}`,
});
const ownerOf = (id: string, email: string) => ({
  user: `user:${email}`,
  relation: "owner",
  object: `account:${id}`,
});
const member = (email: string) => ({
  user: `user:${email}`,
  relation: "member",
  object: "app:account",
});

const coveredBy = (id: string, code: string) => ({
  user: `coverage:${code}`,
  relation: "coverage",
  object: `account:${id}`,
});

let store = fakeTupleStore();

beforeEach(() => {
  store = fakeTupleStore();
});

describe("reconcileTuples, for Account", () => {
  it("writes every Account's tuples and its Owner's membership again", async () => {
    await reconcileTuples(db, store, accountTuples);

    expect(store.tuples).toEqual(
      expect.arrayContaining([
        platform(acme.id),
        ownerOf(acme.id, acme.ownerEmail),
        member(acme.ownerEmail),
      ]),
    );
  });

  it("links every Account to its Country's and Region's coverage again, Archived ones too", async () => {
    const data = createAccountData(db, alice, memoryPublisher(), store);
    const added = await data.addAccount({
      name: "Lomond Painting",
      country: "GB",
      region: "GB-SCT",
      plan: "Team",
      status: "Active",
      ownerEmail: "isla@lomond.test",
      customerSince: "2026-02-02",
      seats: 12,
    });
    if (!added.ok) throw new Error("not added");
    const { id } = added.value;
    await data.archiveAccount(id);
    store = fakeTupleStore();

    await reconcileTuples(db, store, accountTuples);

    expect(store.tuples).toEqual(
      expect.arrayContaining([
        ...["coverage:GB", "coverage:GB-SCT"].map((user) => ({
          user,
          relation: "coverage",
          object: `account:${id}`,
        })),
        // Seeded, in England.
        {
          user: "coverage:GB-ENG",
          relation: "coverage",
          object: `account:${acme.id}`,
        },
      ]),
    );
  });

  it("deletes the links to a Country and Region the Account has left", async () => {
    store = fakeTupleStore([
      coveredBy(acme.id, "IE"),
      coveredBy(acme.id, "GB-SCT"),
      coveredBy(acme.id, "GB"),
    ]);

    const { removed } = await reconcileTuples(db, store, accountTuples);

    expect(removed).toBe(2);
    expect(
      store.tuples.filter(
        ({ relation, object }) =>
          relation === "coverage" && object === `account:${acme.id}`,
      ),
    ).toEqual([coveredBy(acme.id, "GB"), coveredBy(acme.id, "GB-ENG")]);
  });

  it("deletes the membership of a User who owns no Account, and leaves other tuples alone", async () => {
    const elsewhere = {
      user: "user:nobody@example.com",
      relation: "member",
      object: "app:worker",
    };
    store = fakeTupleStore([
      member("nobody@example.com"),
      member(acme.ownerEmail),
      elsewhere,
    ]);

    const { removed } = await reconcileTuples(db, store, accountTuples);

    expect(removed).toBe(1);
    expect(store.tuples).not.toContainEqual(member("nobody@example.com"));
    expect(store.tuples).toContainEqual(member(acme.ownerEmail));
    expect(store.tuples).toContainEqual(elsewhere);
  });

  // Payroll, an Unmigrated Application, has only fixed tuples: its viewers
  // are the Account App's members, through its `account_app`.
  it("leaves Payroll's fixed tuples alone", async () => {
    const payroll = [
      { user: "platform:poc", relation: "platform", object: "app:payroll" },
      { user: "app:account", relation: "account_app", object: "app:payroll" },
    ];
    store = fakeTupleStore(payroll);

    await reconcileTuples(db, store, accountTuples);

    expect(store.tuples).toEqual(expect.arrayContaining(payroll));
  });

  it("keeps the membership of an Owner whose only Account is Archived", async () => {
    const data = createAccountData(db, alice, memoryPublisher(), store);
    const added = await data.addAccount({
      name: "Novak Painting",
      country: "GB",
      region: null,
      plan: "Team",
      status: "Active",
      ownerEmail: "mia@novak.test",
      customerSince: "2026-02-02",
      seats: 12,
    });
    if (!added.ok) throw new Error("not added");
    await data.archiveAccount(added.value.id);
    store = fakeTupleStore([member("mia@novak.test")]);

    await reconcileTuples(db, store, accountTuples);

    expect(store.tuples).toContainEqual(member("mia@novak.test"));
  });

  it("writes every member's roles and memberships again, and deletes the membership of a User who is no member", async () => {
    const data = createAccountData(db, alice, memoryPublisher(), store);
    const added = await data.addAccount({
      name: "Orla Painting",
      country: "GB",
      region: null,
      plan: "Team",
      status: "Active",
      ownerEmail: "orla@orla.test",
      customerSince: "2026-02-02",
      seats: 12,
    });
    if (!added.ok) throw new Error("not added");
    const { id } = added.value;
    await data.addMember(id, {
      email: "pam@orla.test",
      roles: ["payroll_manager"],
    });
    const accountMember = (email: string) => ({
      user: `user:${email}`,
      relation: "account_member",
      object: "app:account",
    });
    const payroll = {
      user: "user:pam@orla.test",
      relation: "payroll_manager",
      object: `account:${id}`,
    };
    store = fakeTupleStore([accountMember("gone@orla.test")]);

    const { removed } = await reconcileTuples(db, store, accountTuples);

    expect(store.tuples).toEqual(
      expect.arrayContaining([
        payroll,
        accountMember("pam@orla.test"),
        ...["app:entities", "app:payroll", "app:files"].map((object) => ({
          user: "user:pam@orla.test",
          relation: "payroll_manager",
          object,
        })),
      ]),
    );
    expect(store.tuples).not.toContainEqual(accountMember("gone@orla.test"));
    expect(removed).toBe(1);
  });

  it("changes nothing when run a second time", async () => {
    store = fakeTupleStore([
      member("nobody@example.com"),
      coveredBy(acme.id, "IE"),
    ]);
    await reconcileTuples(db, store, accountTuples);
    const after = [...store.tuples];
    store.changed = 0;

    const { removed } = await reconcileTuples(db, store, accountTuples);

    expect(removed).toBe(0);
    expect(store.changed).toBe(0);
    expect(store.tuples).toEqual(after);
  });
});
