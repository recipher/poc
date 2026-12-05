import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { accounts as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Writes get their own database, so they don't disturb the reads' tests.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, roles: ["administrator"] };
const data = createAccountData(db, user);

const juniper: AccountInput = {
  name: "Juniper Builds",
  owner: "Ada Byrne",
  plan: "Team",
  status: "Trial",
  country: "IE",
  customerSince: "2026-02-02",
  seats: 5,
};

const acme = seeded.find((account) => account.name === "Acme Construction")!;
const { id: acmeId, ...acmeInput } = acme;

/** Who created and last changed an Account, and when: no page shows them. */
const audit = (id: string) =>
  owner
    .selectFrom("accounts")
    .select(["createdBy", "updatedBy", "updatedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

describe("adding an Account", () => {
  it("adds it with a new ULID, by the User, and finds it in the list", async () => {
    const added = await data.addAccount(juniper);

    expect(added).toEqual({
      ok: true,
      value: { id: expect.stringMatching(/^[0-9A-Z]{26}$/), ...juniper },
    });
    const { id } = (added as { value: { id: string } }).value;
    expect(await data.findAccount(id)).toEqual({ id, ...juniper });
    expect(await data.searchAccounts("juniper")).toEqual([{ id, ...juniper }]);
    expect(await audit(id)).toMatchObject({
      createdBy: alice,
      updatedBy: alice,
    });
  });

  it("lets two Accounts share a name", async () => {
    const twin = { ...juniper, name: "Acme Construction" };

    expect(await data.addAccount(twin)).toMatchObject({ ok: true });
    expect(await data.searchAccounts("acme construction")).toHaveLength(2);
  });
});

describe("editing an Account", () => {
  it("replaces every field, recording the User as its Author", async () => {
    const before = await audit(acmeId);

    expect(await data.editAccount(acmeId, juniper)).toEqual({
      ok: true,
      value: { id: acmeId, ...juniper },
    });
    expect(await data.findAccount(acmeId)).toEqual({ id: acmeId, ...juniper });
    const after = await audit(acmeId);
    expect(after).toMatchObject({ createdBy: SYSTEM, updatedBy: alice });
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("writes nothing for an edit that changes nothing", async () => {
    const brightside = seeded.find((a) => a.name === "Brightside Homes")!;
    const { id, ...unchanged } = brightside;
    const before = await audit(id);

    expect(await data.editAccount(id, unchanged)).toEqual({
      ok: true,
      value: brightside,
    });
    expect(await audit(id)).toEqual(before);
    expect(before.updatedBy).toEqual(SYSTEM);
  });

  it("finds nothing to edit for an unknown id", async () => {
    expect(
      await data.editAccount("01KH00000000000000000000AA", acmeInput),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.editAccount("nope", acmeInput)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});
