// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { AccountEvent } from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { accountEvent, accountRecord } from "../test/events.ts";
import { receive } from "./receive.server.ts";

// Account's Events clear the cached Pay runs lists (ADRs 0035, 0062) of the
// Account's Owner and members before and after: whose Accounts, and so
// whose Pay runs, the change may have moved. An Operations team's clear its
// members', whose Accounts it covers (ADR 0123).

const db = await testDb<DB>();
const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const cache = listCache(db);
const fetched = new Date("2026-12-05T10:00:00.000Z");
const key = (email: string) => ({
  email,
  relation: "can_view_legal_entities",
  type: "account",
});

/** Caches a list for each of `emails`, as a list's miss would. */
async function cached(...emails: string[]) {
  for (const email of emails) {
    await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
  }
}

const fetchedAt = async (email: string) =>
  (await cache.get(key(email)))?.fetchedAt;

describe("Account's Events and the cached Pay runs lists", () => {
  it("clear the lists of the Owner and members before and after", async () => {
    await cached(
      "old@owner.test",
      "new@owner.test",
      "gone@member.test",
      "kept@member.test",
      "added@member.test",
      "bystander@owner.test",
    );
    const account = accountRecord({ ownerEmail: "old@owner.test" });
    await receive(db, accountEvent("Account added", account));
    await cached("old@owner.test");
    const changed = accountEvent("Account changed", {
      ...account,
      ownerEmail: "New@Owner.test",
      members: [
        { email: "kept@member.test", roles: ["payroll_manager"] },
        { email: "added@member.test", roles: ["payroll_manager"] },
      ],
      version: 2,
    }) as AccountEvent;
    changed.detail.before = {
      ownerEmail: "old@owner.test",
      members: [
        { email: "gone@member.test", roles: ["payroll_manager"] },
        { email: "kept@member.test", roles: ["workforce_manager"] },
      ],
    };

    await receive(db, changed);

    for (const email of [
      "old@owner.test",
      "new@owner.test",
      "gone@member.test",
      "kept@member.test",
      "added@member.test",
    ]) {
      expect(await fetchedAt(email)).toEqual(new Date(0));
    }
    expect(await fetchedAt("bystander@owner.test")).toEqual(fetched);
  });

  it("clear those the Copy held before, though the Event's `before` doesn't say", async () => {
    const account = accountRecord({
      ownerEmail: "first@owner.test",
      members: [{ email: "first@member.test", roles: ["payroll_manager"] }],
    });
    await receive(db, accountEvent("Account added", account));
    await cached("first@owner.test", "first@member.test", "next@owner.test");

    // Its Owner and members both replaced, with no `before`, as an Event
    // from a publisher that doesn't send one would say it.
    await receive(
      db,
      accountEvent("Account changed", {
        ...account,
        ownerEmail: "next@owner.test",
        members: [],
        version: 2,
      }),
    );

    expect(await fetchedAt("first@owner.test")).toEqual(new Date(0));
    expect(await fetchedAt("first@member.test")).toEqual(new Date(0));
    expect(await fetchedAt("next@owner.test")).toEqual(new Date(0));
  });

  it("keep the Owner and members on the Copy, for the next Event to clear", async () => {
    const account = accountRecord({
      ownerEmail: "Keeper@Owner.test",
      members: [{ email: "Member@Kept.test", roles: ["payroll_manager"] }],
    });
    await receive(db, accountEvent("Account added", account));
    // An Event from before Accounts had members keeps the ones held.
    const withoutMembers = { ...account, members: undefined };
    await receive(
      db,
      accountEvent("Account changed", { ...withoutMembers, version: 2 }),
    );
    await cached("keeper@owner.test", "member@kept.test");

    await receive(
      db,
      accountEvent("Account archived", {
        ...withoutMembers,
        archived: true,
        version: 3,
      }),
    );

    expect(await fetchedAt("keeper@owner.test")).toEqual(new Date(0));
    expect(await fetchedAt("member@kept.test")).toEqual(new Date(0));
  });

  it("clear nothing for a repeat, an older version or an announcement", async () => {
    const account = accountRecord({ ownerEmail: "steady@owner.test" });
    await receive(
      db,
      accountEvent("Account added", { ...account, version: 2 }),
    );
    await cached("steady@owner.test");

    await receive(
      db,
      accountEvent("Account added", { ...account, version: 2 }),
    );
    await receive(db, accountEvent("Account changed", account));
    await receive(
      db,
      accountEvent("Account announced", { ...account, version: 3 }),
    );

    expect(await fetchedAt("steady@owner.test")).toEqual(fetched);
  });
});

describe("an Operations team's Event", () => {
  it("clears the cached lists of its members before and after, unless it's announced", async () => {
    const cache = listCache(db);
    const fetched = new Date("2026-12-09T09:00:00Z");
    const list = (email: string) => ({
      email,
      relation: "can_view_legal_entities",
      type: "account",
    });
    const emails = ["left@team.test", "stays@team.test", "other@team.test"];
    const fetchedAts = () =>
      Promise.all(
        emails.map(async (email) => (await cache.get(list(email)))?.fetchedAt),
      );
    for (const email of emails) {
      await cache.put(list(email), { ids: ["x"], fetchedAt: fetched });
    }
    const event = (
      detailType: "Operations team changed" | "Operations team announced",
    ): ReceivedEvent => ({
      source: "poc.entities",
      detailType,
      detail: {
        id: "01KH0000000000000000000ET1",
        by,
        operationsTeam: {
          id: "01KH00000000000000000000T1",
          name: "UK Team",
          kind: "account",
          country: "GB",
          region: null,
          members: [{ email: "Stays@team.test" }],
          archived: false,
          version: 2,
          updatedAt: "2026-12-09T10:00:00.000Z",
          updatedBy: by,
        },
        before: {
          members: [{ email: "left@team.test" }, { email: "stays@team.test" }],
        },
      },
    });

    await receive(db, event("Operations team announced"));
    expect(await fetchedAts()).toEqual([fetched, fetched, fetched]);

    await receive(db, event("Operations team changed"));
    expect(await fetchedAts()).toEqual([new Date(0), new Date(0), fetched]);
  });
});
