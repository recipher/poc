// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountAnnouncedEvent,
  AccountDetailType,
  AccountEvent,
  AccountRecord,
} from "@poc/events";
import { listCache } from "@poc/fga/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "./receive.server.ts";

// Time's Copy of Accounts, filled from Account's Events: Worker's Account
// columns, plus Region and the Account's Closures and Worked Holidays.

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/** An Account Time's Copy doesn't hold. */
const northwind: AccountRecord = {
  id: "01KH00000000000000000000A1",
  name: "Northwind Traders",
  ownerEmail: "owner@northwind.test",
  country: "GB",
  region: "GB-SCT",
  plan: "Team",
  status: "Active",
  customerSince: "2021-03-14",
  seats: 3,
  members: [{ email: "Member@Northwind.test", roles: ["workforce_manager"] }],
  closures: [
    { date: "2026-12-24", name: "Christmas Eve" },
    { date: "2026-12-31" },
  ],
  workedHolidays: [{ date: "2026-12-26" }],
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
/** A hand-made Account Event, as Account publishes it. */
function event(
  detailType: AccountDetailType | AccountAnnouncedEvent["detailType"],
  account: Partial<AccountRecord> = {},
  before?: Record<string, unknown>,
): AccountEvent | AccountAnnouncedEvent {
  events += 1;
  return {
    source: "poc.account",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      account: { ...northwind, ...account },
      ...(before && { before }),
    },
  };
}

const copyOf = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Account's Events into Time's Copy of Accounts", () => {
  it("adds an Account it hasn't seen, with its Owner, members, Region, Closures and Worked Holidays", async () => {
    await receive(db, event("Account added"));

    expect(await copyOf(northwind.id)).toEqual({
      id: northwind.id,
      name: "Northwind Traders",
      country: "GB",
      region: "GB-SCT",
      ownerEmail: "owner@northwind.test",
      memberEmails: ["member@northwind.test"],
      closures: [
        { date: "2026-12-24", name: "Christmas Eve" },
        { date: "2026-12-31", name: null },
      ],
      workedHolidays: ["2026-12-26"],
      archived: false,
      version: 1,
    });
  });

  it("reads an Account without Closures, Worked Holidays, Region or Owner as having none", async () => {
    const id = "01KH00000000000000000000A2";
    // As a publisher from before Accounts had them sends it.
    await receive(
      db,
      event("Account added", {
        id,
        closures: undefined,
        workedHolidays: undefined,
        region: undefined,
        ownerEmail: undefined,
      }),
    );

    expect(await copyOf(id)).toMatchObject({
      region: null,
      ownerEmail: null,
      closures: [],
      workedHolidays: [],
    });
  });

  it.each([
    [
      "Account changed",
      "01KH00000000000000000000B1",
      { name: "Northwind Ltd", version: 2 },
    ],
    [
      "Account archived",
      "01KH00000000000000000000B2",
      { archived: true, version: 3 },
    ],
    [
      "Account restored",
      "01KH00000000000000000000B3",
      { archived: false, version: 4 },
    ],
    [
      "Account announced",
      "01KH00000000000000000000B4",
      { name: "Northwind plc", version: 5 },
    ],
  ] as const)(
    "applies %s at a higher version",
    async (detailType, id, account) => {
      await receive(
        db,
        event("Account added", {
          id,
          archived: !("archived" in account && account.archived),
        }),
      );

      await receive(db, event(detailType, { id, ...account }));

      expect(await copyOf(id)).toMatchObject(account);
    },
  );

  it("ignores an older version arriving after a newer one", async () => {
    const id = "01KH00000000000000000000A3";
    await receive(
      db,
      event("Account changed", { id, name: "Northwind Ltd", version: 3 }),
    );

    await receive(
      db,
      event("Account changed", { id, name: "Northwind Co", version: 2 }),
    );

    expect(await copyOf(id)).toMatchObject({
      name: "Northwind Ltd",
      version: 3,
    });
  });
});

describe("clearing Time's cached lists from Account's Events", () => {
  const cache = listCache(db);
  const key = (email: string) => ({
    email,
    relation: "can_view",
    type: "worker",
  });
  const fetched = new Date("2026-12-09T09:00:00Z");
  /** Each of `emails` has a cached Worker list, fetched at `fetched`. */
  async function cached(...emails: string[]) {
    for (const email of emails) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
    }
  }
  /** Which of `emails` have had their cached list cleared. */
  async function cleared(...emails: string[]) {
    const found: string[] = [];
    for (const email of emails) {
      const entry = await cache.get(key(email));
      if (entry?.fetchedAt.getTime() === 0) found.push(email);
    }
    return found;
  }

  it("clears the Owner and members before and after", async () => {
    const id = "01KH00000000000000000000D1";
    await receive(
      db,
      event("Account added", {
        id,
        ownerEmail: "old@owner.test",
        members: [{ email: "old@member.test", roles: ["workforce_manager"] }],
      }),
    );
    const everyone = [
      "old@owner.test",
      "new@owner.test",
      "old@member.test",
      "new@member.test",
      "bystander@owner.test",
    ];
    await cached(...everyone);

    await receive(
      db,
      event(
        "Account changed",
        {
          id,
          ownerEmail: " New@Owner.TEST",
          members: [{ email: "new@member.test", roles: ["workforce_manager"] }],
          version: 2,
        },
        {
          ownerEmail: "old@owner.test",
          members: [{ email: "old@member.test", roles: ["workforce_manager"] }],
        },
      ),
    );

    expect(await cleared(...everyone)).toEqual([
      "old@owner.test",
      "new@owner.test",
      "old@member.test",
      "new@member.test",
    ]);
  });

  it("clears the Owner before from the Copy, when the Event's `before` doesn't say", async () => {
    const id = "01KH00000000000000000000D2";
    await receive(
      db,
      event("Account added", { id, ownerEmail: "was@owner.test" }),
    );
    await cached("was@owner.test");

    await receive(
      db,
      event("Account changed", {
        id,
        ownerEmail: "now@owner.test",
        version: 2,
      }),
    );

    expect(await cleared("was@owner.test")).toEqual(["was@owner.test"]);
  });

  it("clears nothing for a repeat or an older version", async () => {
    const id = "01KH00000000000000000000D3";
    const changed = event("Account changed", {
      id,
      ownerEmail: "kept@owner.test",
      version: 2,
    });
    await receive(db, changed);
    await cached(
      "kept@owner.test",
      "stale@owner.test",
      "member@northwind.test",
    );

    await receive(db, changed);
    await receive(
      db,
      event("Account added", { id, ownerEmail: "stale@owner.test" }),
    );

    expect(
      await cleared(
        "kept@owner.test",
        "stale@owner.test",
        "member@northwind.test",
      ),
    ).toEqual([]);
  });

  it("clears nothing for Account announced, which only fills the Copy", async () => {
    const id = "01KH00000000000000000000D4";
    await cached("announced@owner.test", "member@northwind.test");

    await receive(
      db,
      event("Account announced", { id, ownerEmail: "announced@owner.test" }),
    );

    expect(await copyOf(id)).toMatchObject({
      ownerEmail: "announced@owner.test",
    });
    expect(
      await cleared("announced@owner.test", "member@northwind.test"),
    ).toEqual([]);
  });
});
