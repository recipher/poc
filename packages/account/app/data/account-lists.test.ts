// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox, listCache } from "@poc/fga/server";
import { fakeAsker, fakeWriter } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { accountTuples } from "./account-tuples.server.ts";
import { createAccountData, moveEmail } from "./accounts.server.ts";

// Its own database, so the list cache and tuple outbox here are this file's.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const writer = fakeWriter();
const data = createAccountData(db, alice, memoryPublisher(), writer);
const cache = listCache(db);

const acme = accounts.find((account) => account.name === "Acme Construction")!;
const granite = accounts.find((account) => account.name === "Granite & Co")!;

let n = 0;
function input(fields: Partial<AccountInput> = {}): AccountInput {
  n += 1;
  return {
    name: `Lists ${n}`,
    country: "GB",
    region: null,
    plan: "Team",
    status: "Active",
    ownerEmail: `lee${n}@lists.test`,
    customerSince: "2026-02-02",
    seats: 3,
    ...fields,
  };
}

const key = (email: string, type = "account", relation = "can_view") => ({
  email,
  relation,
  type,
});
const fetched = new Date("2026-12-09T09:00:00Z");
async function cached(...emails: string[]) {
  for (const email of emails) {
    await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
  }
}
const fetchedAt = async (email: string) =>
  (await cache.get(key(email)))?.fetchedAt;

beforeEach(async () => {
  // What the seed left, written before each test, so each sees only its own.
  await drainTupleOutbox(db, writer, accountTuples);
  writer.clear();
  writer.failing = false;
});

describe("the list cache in Account's database", () => {
  it("holds nothing for a User it has no answer for", async () => {
    expect(await cache.get(key("nobody@lists.test"))).toBeUndefined();
  });

  it("gives back the answer put, and replaces it", async () => {
    await cache.put(key("pat@lists.test"), {
      ids: ["1", "2"],
      fetchedAt: fetched,
    });
    expect(await cache.get(key("pat@lists.test"))).toEqual({
      ids: ["1", "2"],
      fetchedAt: fetched,
    });

    const later = new Date("2026-12-09T09:10:00Z");
    await cache.put(key("pat@lists.test"), { ids: [], fetchedAt: later });
    expect(await cache.get(key("pat@lists.test"))).toEqual({
      ids: [],
      fetchedAt: later,
    });
  });

  it("keeps each relation's and type's answer apart", async () => {
    await cache.put(key("rio@lists.test"), { ids: ["1"], fetchedAt: fetched });
    await cache.put(key("rio@lists.test", "account", "can_add_worker"), {
      ids: ["2"],
      fetchedAt: fetched,
    });

    expect((await cache.get(key("rio@lists.test")))?.ids).toEqual(["1"]);
    expect(
      (await cache.get(key("rio@lists.test", "account", "can_add_worker")))
        ?.ids,
    ).toEqual(["2"]);
    expect(await cache.get(key("rio@lists.test", "worker"))).toBeUndefined();
  });

  it("clears by setting each of the emails' answers' fetched_at to the epoch, keeping the ids", async () => {
    await cached("sam@lists.test", "sid@lists.test");

    await cache.clear(["sam@lists.test"]);

    expect(await cache.get(key("sam@lists.test"))).toEqual({
      ids: ["x"],
      fetchedAt: new Date(0),
    });
    expect(await fetchedAt("sid@lists.test")).toEqual(fetched);
  });
});

describe("Account's drain clears the lists of the emails it touches", () => {
  it("clears a new Account's Owner's", async () => {
    await cached("lee-new@lists.test", "bystander@lists.test");

    await data.addAccount(input({ ownerEmail: " Lee-New@Lists.TEST" }));

    expect(await fetchedAt("lee-new@lists.test")).toEqual(new Date(0));
    expect(await fetchedAt("bystander@lists.test")).toEqual(fetched);
  });

  it("clears the old and new Owners' on an Owner change", async () => {
    const account = input();
    const added = await data.addAccount(account);
    if (!added.ok) throw new Error("not added");
    await cached(account.ownerEmail, "ola@lists.test");

    await data.editAccount(added.value.id, {
      ...account,
      ownerEmail: "ola@lists.test",
    });

    expect(await fetchedAt(account.ownerEmail)).toEqual(new Date(0));
    expect(await fetchedAt("ola@lists.test")).toEqual(new Date(0));
  });

  it("clears the Author's own on a change of Country, which may leave their coverage", async () => {
    const account = input();
    const added = await data.addAccount(account);
    if (!added.ok) throw new Error("not added");
    await cached(alice.email, "bystander@lists.test");

    await data.editAccount(added.value.id, { ...account, country: "FR" });

    expect(await fetchedAt(alice.email)).toEqual(new Date(0));
    expect(await fetchedAt("bystander@lists.test")).toEqual(fetched);
  });

  it("clears the old and new emails' on an Email change", async () => {
    const account = input();
    await data.addAccount(account);
    await cached(account.ownerEmail, "lee-moved@lists.test");

    await moveEmail(db, memoryPublisher(), writer, {
      from: account.ownerEmail,
      to: "lee-moved@lists.test",
    });

    expect(await fetchedAt(account.ownerEmail)).toEqual(new Date(0));
    expect(await fetchedAt("lee-moved@lists.test")).toEqual(new Date(0));
  });

  it("clears a member's when they're added, their roles change, or they're removed", async () => {
    const account = input({ ownerEmail: "lee-members@lists.test" });
    const added = await data.addAccount(account);
    if (!added.ok) throw new Error("not added");
    const { id } = added.value;
    const pam = "pam-members@lists.test";

    await cached(pam, "bystander@lists.test");
    await data.addMember(id, { email: pam, roles: ["payroll_manager"] });
    expect(await fetchedAt(pam)).toEqual(new Date(0));
    expect(await fetchedAt("bystander@lists.test")).toEqual(fetched);

    await cached(pam);
    await data.changeMemberRoles(id, {
      email: pam,
      roles: ["workforce_manager"],
    });
    expect(await fetchedAt(pam)).toEqual(new Date(0));

    await cached(pam);
    await data.removeMember(id, pam);
    expect(await fetchedAt(pam)).toEqual(new Date(0));
  });

  it("clears nothing when FGA doesn't take the tuples, leaving them for the next drain", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const account = input();
    writer.failing = true;
    await cached(account.ownerEmail);

    await data.addAccount(account);
    expect(await fetchedAt(account.ownerEmail)).toEqual(fetched);

    writer.failing = false;
    await drainTupleOutbox(db, writer, accountTuples);
    expect(await fetchedAt(account.ownerEmail)).toEqual(new Date(0));
    expect(error).toHaveBeenCalledWith(
      "Couldn't write the tuple outbox to FGA after a write; the sweep will.",
      expect.objectContaining({ name: "FgaWriteFailed" }),
    );
  });
});

describe("the Accounts a User may see", () => {
  it("are all for an Administrator", async () => {
    const asker = fakeAsker({ "platform:poc": ["administrator"] });

    expect(await data.viewableAccounts(asker)).toBe("all");
  });

  it("are the ids FGA lists for anyone else", async () => {
    const asker = fakeAsker({
      [`account:${acme.id}`]: ["can_view"],
      [`account:${granite.id}`]: ["can_view"],
    });

    expect(await data.viewableAccounts(asker)).toEqual([acme.id, granite.id]);
  });
});

describe("searching the Accounts a User may see", () => {
  it("lists only those ids, counting and paging only them", async () => {
    const page = await data.searchAccounts("", {
      visible: [granite.id, acme.id],
      size: 1,
    });

    expect(page.accounts.map((account) => account.name)).toEqual([
      "Acme Construction",
    ]);
    expect(page.pages).toBe(2);
  });

  it("still searches and filters Archived Accounts among them", async () => {
    const account = input({ name: "Lists Archived" });
    const added = await data.addAccount(account);
    if (!added.ok) throw new Error("not added");
    await data.archiveAccount(added.value.id);
    const visible = [acme.id, granite.id, added.value.id];

    expect(
      (await data.searchAccounts("granite", { visible })).accounts.map(
        (each) => each.id,
      ),
    ).toEqual([granite.id]);
    expect(
      (await data.searchAccounts("", { visible, archived: true })).accounts.map(
        (each) => each.id,
      ),
    ).toEqual([added.value.id]);
  });

  it("lists nothing, on one page, for no ids", async () => {
    expect(await data.searchAccounts("", { visible: [] })).toEqual({
      accounts: [],
      page: 1,
      pages: 1,
      total: 0,
    });
  });

  it("counts every match, however few a page shows", async () => {
    const page = await data.searchAccounts("", {
      visible: [granite.id, acme.id],
      size: 1,
    });

    expect(page.total).toBe(2);
  });

  it("lists only a Country's, and only those with a status", async () => {
    const all = { visible: "all" as const, size: 100 };
    const named = async (options: Parameters<typeof data.searchAccounts>[1]) =>
      (await data.searchAccounts("", options)).accounts.map(({ name }) => name);

    expect(await named({ ...all, country: "AU" })).toEqual(["Granite & Co"]);
    expect(await named({ ...all, status: "Trial" })).toEqual([
      "Cobalt Facilities",
      "Granite & Co",
    ]);
    expect(await named({ ...all, status: "Trial", country: "DE" })).toEqual([
      "Cobalt Facilities",
    ]);
    expect(await named({ ...all, status: "Churned", country: "DE" })).toEqual(
      [],
    );
  });

  it("lists every Account for all", async () => {
    const all = await data.searchAccounts("", { visible: "all", size: 100 });

    expect(all.accounts.length).toBeGreaterThan(2);
  });
});
