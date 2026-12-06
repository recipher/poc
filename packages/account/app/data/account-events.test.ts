import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { accounts as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Its own database, so the Events and versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, roles: ["administrator"] };

/** The factory as the User, publishing to memory. */
function writer() {
  const publisher = memoryPublisher();
  return { data: createAccountData(db, user, publisher), publisher };
}

const outbox = () => db.selectFrom("outbox").select("id").execute();

const juniper: AccountInput = {
  name: "Juniper Builds",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Trial",
  country: "IE",
  customerSince: "2026-02-02",
  seats: 5,
};

/**
 * The seeded Account named `name`: its id, and its fields as Account holds
 * them, the old owner name unread and no Owner email until the seed gives it
 * one.
 */
const byName = (name: string) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, owner, ...fields } = seeded.find(
    (account) => account.name === name,
  )!;
  return { id, fields: { ownerEmail: null as string | null, ...fields } };
};

/**
 * An Event's detail, as the User's write announced it: the old owner name
 * blank, so receivers one deploy behind still parse it.
 */
const announced = (account: object) => ({
  id: expect.stringMatching(/^[0-9A-Z]{26}$/),
  by: alice,
  account: {
    ...account,
    owner: "",
    updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    updatedBy: alice,
  },
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Account's writes announce Events", () => {
  it("announces an added Account at version 1", async () => {
    const { data, publisher } = writer();

    const added = await data.addAccount(juniper);

    const { id } = (added as { value: { id: string } }).value;
    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account added",
        detail: announced({ id, ...juniper, archived: false, version: 1 }),
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces an edit, with the whole Account and its next version", async () => {
    const { data, publisher } = writer();
    const { id } = byName("Acme Construction");

    await data.editAccount(id, juniper);

    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: announced({ id, ...juniper, archived: false, version: 2 }),
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces Archiving, then restoring, each with the next version", async () => {
    const { data, publisher } = writer();
    const { id, fields } = byName("Cobalt Facilities");

    await data.archiveAccount(id);
    await data.restoreAccount(id);

    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account archived",
        detail: announced({ id, ...fields, archived: true, version: 2 }),
      },
      {
        source: "poc.account",
        detailType: "Account restored",
        detail: announced({ id, ...fields, archived: false, version: 3 }),
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces nothing, and keeps the version, when nothing changes", async () => {
    const { data, publisher } = writer();
    const { id, fields } = byName("Brightside Homes");
    const input = { ...fields, ownerEmail: "tom@x.test" };
    await data.editAccount(id, input);
    publisher.published.length = 0;

    await data.editAccount(id, input);
    await data.restoreAccount(id);
    await data.archiveAccount(id);
    publisher.published.length = 0;
    await data.archiveAccount(id);
    await data.editAccount(id, juniper);
    await data.editAccount("01KH00000000000000000000AA", juniper);
    await data.restoreAccount("01KH00000000000000000000AA");

    expect(publisher.published).toEqual([]);
    expect(
      await db
        .selectFrom("accounts")
        .select("version")
        .where("id", "=", id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ version: 3 });
  });

  it("still saves when publishing fails, keeping the Event in the outbox", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const data = createAccountData(
      db,
      user,
      memoryPublisher({ throws: new Error("no network") }),
    );
    const { id } = byName("Dunmore Estates");

    const edited = await data.editAccount(id, juniper);

    expect(edited).toMatchObject({ ok: true, value: { id, ...juniper } });
    expect(await data.findAccount(id)).toMatchObject(juniper);
    expect(await outbox()).toHaveLength(1);
    expect(error).toHaveBeenCalled();

    // The next write's drain publishes it too, older first.
    const { data: next, publisher } = writer();
    await next.restoreAccount(byName("Fairway Lettings").id);
    await next.archiveAccount(byName("Fairway Lettings").id);
    expect(publisher.published.map((event) => event.detailType)).toEqual([
      "Account changed",
      "Account archived",
    ]);
    expect(await outbox()).toEqual([]);
  });
});
