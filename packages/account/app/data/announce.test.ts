import type { AccountAnnouncedEvent } from "@poc/events";
import { memoryPublisher, PublishError } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { accounts as seeded } from "../../db/seeded-accounts.ts";
import { announceAccounts } from "./announce.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Its own database, so the Accounts and versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const system = { id: "system", name: "System", email: "" };

const acme = seeded.find(({ name }) => name === "Acme Construction")!;
const cobalt = seeded.find(({ name }) => name === "Cobalt Facilities")!;

describe("npm run announce", () => {
  it("puts one Account announced per Account on the Bus, Archived ones included, whole and at its current version", async () => {
    const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());
    await data.archiveAccount(cobalt.id);
    const bus = memoryPublisher<AccountAnnouncedEvent>();

    const announced = await announceAccounts(db, bus);

    expect(announced).toBe(seeded.length);
    expect(bus.published).toHaveLength(seeded.length);
    expect(
      new Set(bus.published.map(({ detail }) => detail.account.id)),
    ).toEqual(new Set(seeded.map(({ id }) => id)));
    expect(
      bus.published.every(
        ({ source, detailType }) =>
          source === "poc.account" && detailType === "Account announced",
      ),
    ).toBe(true);
    expect(
      bus.published.find(({ detail }) => detail.account.id === acme.id)!.detail,
    ).toEqual({
      id: expect.stringMatching(/^[0-9A-Z]{26}$/),
      by: system,
      account: {
        ...acme,
        closures: [],
        workedHolidays: [],
        archived: false,
        version: 1,
        updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
        updatedBy: expect.objectContaining({ id: expect.any(String) }),
      },
    });
    expect(
      bus.published.find(({ detail }) => detail.account.id === cobalt.id)!
        .detail.account,
    ).toMatchObject({ archived: true, version: 2, updatedBy: alice });
  });

  it("carries each Account's Closures and Worked Holidays, so a refilled Copy keeps them", async () => {
    const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());
    await data.addClosure(acme.id, {
      date: "2026-12-24",
      name: "Christmas Eve",
    });
    await data.addWorkedHoliday(acme.id, "2026-12-28");
    const bus = memoryPublisher<AccountAnnouncedEvent>();

    await announceAccounts(db, bus);

    const account = (id: string) =>
      bus.published.find(({ detail }) => detail.account.id === id)!.detail
        .account;
    expect(account(acme.id)).toMatchObject({
      closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
      workedHolidays: [{ date: "2026-12-28" }],
    });
    expect(account(cobalt.id)).toMatchObject({
      closures: [],
      workedHolidays: [],
    });
  });

  it("announces them again, each with a new Event id, when run again", async () => {
    const first = memoryPublisher<AccountAnnouncedEvent>();
    const second = memoryPublisher<AccountAnnouncedEvent>();

    await announceAccounts(db, first);
    await announceAccounts(db, second);

    expect(second.published.map(({ detail }) => detail.account)).toEqual(
      first.published.map(({ detail }) => detail.account),
    );
    const ids = [...first.published, ...second.published].map(
      ({ detail }) => detail.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("goes on past a refused batch, then throws naming how many weren't announced", async () => {
    const bus = memoryPublisher<AccountAnnouncedEvent>({
      refuses: ({ detail }) => detail.account.id === acme.id,
    });

    await expect(announceAccounts(db, bus)).rejects.toThrow(PublishError);

    expect(bus.published).toHaveLength(seeded.length - 1);
  });

  // Last, as it adds Accounts the others don't expect.
  it("puts at most 10 on the Bus at a time, as PutEvents takes", async () => {
    const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());
    for (const n of [1, 2, 3, 4, 5]) {
      await data.addAccount({
        name: `Juniper Builds ${n}`,
        ownerEmail: "ada@x.test",
        plan: "Team",
        status: "Trial",
        country: "IE",
        region: null,
        customerSince: "2026-02-02",
        seats: 5,
      });
    }
    const bus = memoryPublisher<AccountAnnouncedEvent>();

    await announceAccounts(db, bus);

    expect(bus.batches.map((batch) => batch.length)).toEqual([10, 3]);
  });
});
