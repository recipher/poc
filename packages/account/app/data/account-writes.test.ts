import { memoryPublisher } from "@poc/events/server";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { accounts as seedAccounts } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Writes get their own database, so they don't disturb the reads' tests.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, roles: ["administrator"] };
const data = createAccountData(db, user, memoryPublisher());

/** The Accounts on the page `searchAccounts` shows. */
const listed = async (...args: Parameters<typeof data.searchAccounts>) =>
  (await data.searchAccounts(...args)).accounts;

/**
 * The seed's Accounts as the pages show them: the old owner name unread, and
 * no Owner email until the seed gives them one.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const seeded = seedAccounts.map(({ owner, ...account }) => ({
  ownerEmail: null as string | null,
  ...account,
}));

const juniper: AccountInput = {
  name: "Juniper Builds",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Trial",
  country: "IE",
  customerSince: "2026-02-02",
  seats: 5,
};

const acme = seeded.find((account) => account.name === "Acme Construction")!;
const { id: acmeId } = acme;
const acmeInput: AccountInput = { ...acme, ownerEmail: "priya@x.test" };

/** Who created and last changed an Account, and when: no page shows them. */
const audit = (id: string) =>
  owner
    .selectFrom("accounts")
    .select(["createdBy", "updatedBy", "updatedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The Owner email and old owner name Postgres holds for the Account `id`. */
const owners = (id: string) =>
  owner
    .selectFrom("accounts")
    .select(["owner", "ownerEmail"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

describe("adding an Account", () => {
  it("adds it with a new ULID, by the User, and finds it in the list", async () => {
    const added = await data.addAccount(juniper);

    expect(added).toEqual({
      ok: true,
      value: {
        id: expect.stringMatching(/^[0-9A-Z]{26}$/),
        ...juniper,
        archived: false,
      },
    });
    const { id } = (added as { value: { id: string } }).value;
    expect(await data.findAccount(id)).toEqual({
      id,
      ...juniper,
      archived: false,
    });
    expect(await listed("juniper")).toEqual([
      { id, ...juniper, archived: false },
    ]);
    expect(await audit(id)).toMatchObject({
      createdBy: alice,
      updatedBy: alice,
    });
    expect(await owners(id)).toEqual({ owner: null, ownerEmail: "ada@x.test" });
  });

  it("lets two Accounts share a name", async () => {
    const twin = { ...juniper, name: "Acme Construction" };

    expect(await data.addAccount(twin)).toMatchObject({ ok: true });
    expect(await listed("acme construction")).toHaveLength(2);
  });
});

describe("editing an Account", () => {
  it("replaces every field, recording the User as its Author", async () => {
    const before = await audit(acmeId);

    expect(await data.editAccount(acmeId, juniper)).toEqual({
      ok: true,
      value: { id: acmeId, ...juniper, archived: false },
    });
    expect(await data.findAccount(acmeId)).toEqual({
      id: acmeId,
      ...juniper,
      archived: false,
    });
    const after = await audit(acmeId);
    expect(after).toMatchObject({ createdBy: SYSTEM, updatedBy: alice });
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
    // The Owner email changes, and the old owner name is left as it was.
    expect(await owners(acmeId)).toEqual({
      owner: "Priya Shah",
      ownerEmail: "ada@x.test",
    });
  });

  it("writes nothing for an edit that changes nothing", async () => {
    const brightside = seeded.find((a) => a.name === "Brightside Homes")!;
    const { id, ...fields } = brightside;
    const unchanged = { ...fields, ownerEmail: "tom@x.test" };
    await data.editAccount(id, unchanged);
    const before = await audit(id);

    expect(await data.editAccount(id, unchanged)).toEqual({
      ok: true,
      value: { id, ...unchanged, archived: false },
    });
    expect(await audit(id)).toEqual(before);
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

describe("archiving an Account", () => {
  const cobalt = seeded.find((a) => a.name === "Cobalt Facilities")!;

  it("Archives it, by the User, leaving it out of the list but open by id", async () => {
    const before = await audit(cobalt.id);

    expect(await data.archiveAccount(cobalt.id)).toEqual({
      ok: true,
      value: { ...cobalt, archived: true },
    });
    expect(await data.findAccount(cobalt.id)).toEqual({
      ...cobalt,
      archived: true,
    });
    expect(await listed("cobalt")).toEqual([]);
    const after = await audit(cobalt.id);
    expect(after).toMatchObject({ createdBy: SYSTEM, updatedBy: alice });
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("writes nothing to Archive an Account that's already Archived", async () => {
    const dunmore = seeded.find((a) => a.name === "Dunmore Estates")!;
    await data.archiveAccount(dunmore.id);
    const before = await audit(dunmore.id);

    expect(await data.archiveAccount(dunmore.id)).toEqual({
      ok: true,
      value: { ...dunmore, archived: true },
    });
    expect(await audit(dunmore.id)).toEqual(before);
  });

  it("finds nothing to Archive for an unknown id", async () => {
    expect(await data.archiveAccount("01KH00000000000000000000AA")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("lists only Archived Accounts when asked, still searching", async () => {
    const harbour = seeded.find((a) => a.name === "Harbour Property Group")!;
    await data.archiveAccount(harbour.id);

    const archived = await listed("", { archived: true });
    expect(archived).toContainEqual({ ...harbour, archived: true });
    expect(archived.every((account) => account.archived)).toBe(true);
    expect(await listed("HARBOUR", { archived: true })).toEqual([
      { ...harbour, archived: true },
    ]);
    expect(await listed("brightside", { archived: true })).toEqual([]);
  });

  it("refuses to edit an Archived Account, changing nothing", async () => {
    const granite = seeded.find((a) => a.name === "Granite & Co")!;
    await data.archiveAccount(granite.id);
    const before = await audit(granite.id);

    expect(await data.editAccount(granite.id, juniper)).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await data.findAccount(granite.id)).toEqual({
      ...granite,
      archived: true,
    });
    expect(await audit(granite.id)).toEqual(before);
  });
});

describe("restoring an Account", () => {
  it("restores an Archived Account, by the User, back into the list", async () => {
    const evergreen = seeded.find((a) => a.name === "Evergreen Maintenance")!;
    await data.archiveAccount(evergreen.id);
    const before = await audit(evergreen.id);

    expect(await data.restoreAccount(evergreen.id)).toEqual({
      ok: true,
      value: { ...evergreen, archived: false },
    });
    expect(await listed("evergreen")).toEqual([
      { ...evergreen, archived: false },
    ]);
    const after = await audit(evergreen.id);
    expect(after.updatedBy).toEqual(alice);
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("writes nothing to restore an Account that isn't Archived", async () => {
    const fairway = seeded.find((a) => a.name === "Fairway Lettings")!;
    const before = await audit(fairway.id);

    expect(await data.restoreAccount(fairway.id)).toEqual({
      ok: true,
      value: { ...fairway, archived: false },
    });
    expect(await audit(fairway.id)).toEqual(before);
    expect(before.updatedBy).toEqual(SYSTEM);
  });

  it("finds nothing to restore for an unknown id", async () => {
    expect(await data.restoreAccount("nope")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});
