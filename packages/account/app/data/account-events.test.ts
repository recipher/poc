import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";

// Its own database, so the Events and versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, nickname: "Al" };

/** The factory as the User, publishing to memory. */
function writer() {
  const publisher = memoryPublisher();
  return {
    data: createAccountData(db, user, publisher, fakeWriter()),
    publisher,
  };
}

const outbox = () => db.selectFrom("outbox").select("id").execute();

const juniper: AccountInput = {
  name: "Juniper Builds",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Trial",
  country: "IE",
  region: null,
  customerSince: "2026-02-02",
  seats: 5,
};

/** The seeded Account named `name`: its id, and its fields as Account holds them. */
const byName = (name: string) => {
  const { id, ...fields } = seeded.find((account) => account.name === name)!;
  return { id, fields };
};

/**
 * An Event's detail, as the User's write announced it: the Account, and the
 * changed fields' `before`, if any.
 */
const announced = (account: object, before?: object) => ({
  id: expect.stringMatching(/^[0-9A-Z]{26}$/),
  by: alice,
  account: {
    // No members, Closures or Worked Holidays, unless the test says.
    members: [],
    closures: [],
    workedHolidays: [],
    ...account,
    updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    updatedBy: alice,
  },
  ...(before && { before }),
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
    expect(publisher.published[0]!.detail).not.toHaveProperty("before");
    // The Owner by email, and no longer the old owner name.
    expect(publisher.published[0]!.detail).not.toHaveProperty("account.owner");
    expect(await outbox()).toEqual([]);
  });

  it("announces an edit, with the whole Account, its next version and what the changed fields were", async () => {
    const { data, publisher } = writer();
    const { id } = byName("Acme Construction");

    await data.editAccount(id, juniper);

    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: announced(
          {
            id,
            ...juniper,
            archived: false,
            version: 2,
            // Acme's seeded members, whom a new Owner keeps.
            members: [
              {
                email: "paulagrant@recipher.co.uk",
                roles: ["payroll_manager"],
              },
              {
                email: "wendycole@recipher.co.uk",
                roles: ["workforce_manager"],
              },
            ],
          },
          {
            name: "Acme Construction",
            ownerEmail: "priyashah@recipher.co.uk",
            plan: "Enterprise",
            status: "Active",
            country: "GB",
            region: "GB-ENG",
            customerSince: "2020-02-11",
            seats: 120,
          },
        ),
      },
    ]);
    const { changes } = await data.listChanges(id);
    expect(publisher.published[0]!.detail).toHaveProperty(
      "before",
      changes[0]!.before,
    );
    expect(await outbox()).toEqual([]);
  });

  it("announces Archiving, then restoring, each with the next version and what it was", async () => {
    const { data, publisher } = writer();
    const { id, fields } = byName("Cobalt Facilities");

    await data.archiveAccount(id);
    await data.restoreAccount(id);

    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account archived",
        detail: announced(
          { id, ...fields, archived: true, version: 2 },
          { archived: false },
        ),
      },
      {
        source: "poc.account",
        detailType: "Account restored",
        detail: announced(
          { id, ...fields, archived: false, version: 3 },
          { archived: true },
        ),
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces each change to the members as a change to the Account, with its members before and after", async () => {
    const { data, publisher } = writer();
    const { id, fields } = byName("Evergreen Maintenance");
    const pam = { email: "pam@recipher.co.uk", roles: ["payroll_manager"] };
    const wes = { email: "wes@recipher.co.uk", roles: ["workforce_manager"] };

    await data.addMember(id, { email: pam.email, roles: ["payroll_manager"] });
    await data.addMember(id, {
      email: wes.email,
      roles: ["workforce_manager"],
    });
    await data.changeMemberRoles(id, {
      email: pam.email,
      roles: ["payroll_manager", "workforce_manager"],
    });
    await data.removeMember(id, wes.email);

    const both = {
      ...pam,
      roles: ["payroll_manager", "workforce_manager"],
    };
    expect(publisher.published).toEqual([
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: announced(
          { id, ...fields, archived: false, version: 2, members: [pam] },
          { members: [] },
        ),
      },
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: announced(
          { id, ...fields, archived: false, version: 3, members: [pam, wes] },
          { members: [pam] },
        ),
      },
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: announced(
          { id, ...fields, archived: false, version: 4, members: [both, wes] },
          { members: [pam, wes] },
        ),
      },
      {
        source: "poc.account",
        detailType: "Account changed",
        detail: announced(
          { id, ...fields, archived: false, version: 5, members: [both] },
          { members: [both, wes] },
        ),
      },
    ]);
  });

  it("announces the members a write leaves, and the member made Owner dropped", async () => {
    const { data, publisher } = writer();
    const { id, fields } = byName("Harbour Property Group");
    const pam = { email: "pam@recipher.co.uk", roles: ["payroll_manager"] };
    await data.addMember(id, { email: pam.email, roles: ["payroll_manager"] });
    publisher.published.length = 0;

    await data.archiveAccount(id);
    await data.restoreAccount(id);
    await data.editAccount(id, { ...fields, ownerEmail: pam.email });

    expect(publisher.published.map((event) => event.detail)).toEqual([
      announced(
        { id, ...fields, archived: true, version: 3, members: [pam] },
        { archived: false },
      ),
      announced(
        { id, ...fields, archived: false, version: 4, members: [pam] },
        { archived: true },
      ),
      announced(
        {
          id,
          ...fields,
          ownerEmail: pam.email,
          archived: false,
          version: 5,
          members: [],
        },
        { ownerEmail: fields.ownerEmail, members: [pam] },
      ),
    ]);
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
      fakeWriter(),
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
