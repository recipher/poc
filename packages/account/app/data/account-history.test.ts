import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import type { Event, WorkerRecord } from "@poc/events";
import { memoryNudger } from "@poc/nudge/server";
import { type Kysely, sql } from "kysely";
import { describe, expect, it } from "vitest";

import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData, type Account } from "./accounts.server.ts";
import { receive as receiveNudging } from "./receive.server.ts";

// Writes get their own database, so they don't disturb other tests.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const receive = (db: Kysely<DB>, event: Event) =>
  receiveNudging(db, event, memoryNudger(), memoryPublisher(), fakeWriter());

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());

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

const seededAccount = (name: string) =>
  seeded.find((account) => account.name === name)!;

const seededAdded = expect.objectContaining({
  kind: "added",
  version: 1,
  by: SYSTEM,
  before: null,
});

const history = async (id: string) =>
  (await data.listChanges(id, { size: 100 })).changes;

describe("an Account's History", () => {
  it("records adding an Account as one `added` Change, by the User, holding every field", async () => {
    const added = await data.addAccount(juniper);
    const { id } = (added as { value: { id: string } }).value;

    expect(await history(id)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "added",
        version: 1,
        by: alice,
        at: expect.any(Date),
        before: null,
        after: { ...juniper, archived: false },
      },
    ]);
  });

  it("records an edit as one `edited` Change, by the User, holding only the fields it changed", async () => {
    const { id, ...acme } = seededAccount("Acme Construction");

    await data.editAccount(id, {
      ...acme,
      plan: "Team",
      seats: 80,
    } as AccountInput);

    expect(await history(id)).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "edited",
        version: 2,
        by: alice,
        at: expect.any(Date),
        before: { plan: "Enterprise", seats: 120 },
        after: { plan: "Team", seats: 80 },
      },
      seededAdded,
    ]);
  });

  it("records Archiving and then Restoring, newest first, each by the User at its own version", async () => {
    const { id } = seededAccount("Brightside Homes");

    await data.archiveAccount(id);
    await data.restoreAccount(id);

    expect(await history(id)).toEqual([
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: alice,
        before: { archived: true },
        after: { archived: false },
      }),
      expect.objectContaining({
        kind: "archived",
        version: 2,
        by: alice,
        before: { archived: false },
        after: { archived: true },
      }),
      seededAdded,
    ]);
  });
});

describe("an Account's members in its History", () => {
  it("records HR manager given and taken away", async () => {
    const result = await data.addAccount({
      ...juniper,
      name: "Heron Works",
      ownerEmail: "ada@heron.test",
    });
    const { id } = (result as { value: Account }).value;
    const email = "hope@heron.test";

    await data.addMember(id, { email, roles: ["hr_manager"] });
    await data.removeMember(id, email);

    const members = [{ email, roles: ["hr_manager"] }];
    expect((await history(id)).slice(0, 2)).toEqual([
      expect.objectContaining({
        kind: "edited",
        by: alice,
        before: { members },
        after: { members: [] },
      }),
      expect.objectContaining({
        kind: "edited",
        by: alice,
        before: { members: [] },
        after: { members },
      }),
    ]);
  });

  it("records each change to its members as an `edited` Change, by the User, holding the members before and after", async () => {
    const added = await data.addAccount({
      ...juniper,
      name: "Osprey Works",
      ownerEmail: "ada@osprey.test",
    });
    const { id } = (added as { value: Account }).value;
    const pam = { email: "pam@osprey.test", roles: ["payroll_manager"] };
    const both = { ...pam, roles: ["payroll_manager", "workforce_manager"] };

    await data.addMember(id, { email: pam.email, roles: ["payroll_manager"] });
    await data.changeMemberRoles(id, {
      email: pam.email,
      roles: ["workforce_manager", "payroll_manager"],
    });
    await data.removeMember(id, pam.email);

    const changes = await history(id);
    expect(changes.slice(0, 3)).toEqual([
      expect.objectContaining({
        kind: "edited",
        version: 4,
        by: alice,
        before: { members: [both] },
        after: { members: [] },
      }),
      expect.objectContaining({
        kind: "edited",
        version: 3,
        by: alice,
        before: { members: [pam] },
        after: { members: [both] },
      }),
      expect.objectContaining({
        kind: "edited",
        version: 2,
        by: alice,
        before: { members: [] },
        after: { members: [pam] },
      }),
    ]);
    expect(changes[3]).toMatchObject({ kind: "added", version: 1 });
    expect(changes[3]!.after).not.toHaveProperty("members");
  });

  it("records a member made the Owner leaving the members in the same Change", async () => {
    const added = await data.addAccount({
      ...juniper,
      name: "Plover Works",
      ownerEmail: "ada@plover.test",
    });
    const { id, ...plover } = (added as { value: Account }).value;
    const pam = { email: "pam@plover.test", roles: ["payroll_manager"] };
    await data.addMember(id, { email: pam.email, roles: ["payroll_manager"] });

    await data.editAccount(id, {
      ...plover,
      ownerEmail: pam.email,
    } as AccountInput);

    expect((await history(id))[0]).toMatchObject({
      kind: "edited",
      version: 3,
      before: { ownerEmail: "ada@plover.test", members: [pam] },
      after: { ownerEmail: pam.email, members: [] },
    });
  });

  it("leaves none for a change to the members that changes nothing, or is refused", async () => {
    const added = await data.addAccount({
      ...juniper,
      name: "Quail Works",
      ownerEmail: "ada@quail.test",
    });
    const { id } = (added as { value: Account }).value;
    await data.addMember(id, {
      email: "pam@quail.test",
      roles: ["payroll_manager"],
    });

    await data.changeMemberRoles(id, {
      email: "pam@quail.test",
      roles: ["payroll_manager"],
    });
    await data.addMember(id, {
      email: "pam@other.test",
      roles: ["payroll_manager"],
    });
    await data.addMember(id, {
      email: "pam@quail.test",
      roles: ["workforce_manager"],
    });

    expect((await history(id)).map(({ version }) => version)).toEqual([2, 1]);
  });
});

describe("paging an Account's History", () => {
  it("pages newest first, showing the last page for one past the end", async () => {
    const added = await data.addAccount({ ...juniper, name: "Kestrel Works" });
    const { id, ...kestrel } = (added as { value: Account }).value;
    for (const seats of [6, 7, 8]) {
      await data.editAccount(id, { ...kestrel, seats } as AccountInput);
    }

    const versions = async (page: number) => {
      const shown = await data.listChanges(id, { page, size: 3 });
      return {
        page: shown.page,
        pages: shown.pages,
        total: shown.total,
        versions: shown.changes.map(({ version }) => version),
      };
    };
    expect(await versions(1)).toEqual({
      page: 1,
      pages: 2,
      total: 4,
      versions: [4, 3, 2],
    });
    expect(await versions(2)).toEqual({
      page: 2,
      pages: 2,
      total: 4,
      versions: [1],
    });
    expect(await versions(9)).toEqual({
      page: 2,
      pages: 2,
      total: 4,
      versions: [1],
    });
  });

  it("has one empty page for a record with no Changes", async () => {
    expect(await data.listChanges("01KH000000000000000000ZZZZ")).toEqual({
      changes: [],
      page: 1,
      pages: 1,
      size: 10,
      total: 0,
    });
  });
});

describe("writes that leave no Change", () => {
  it("leaves none for an edit that changes nothing", async () => {
    const { id, ...cobalt } = seededAccount("Cobalt Facilities");

    await data.editAccount(id, cobalt as AccountInput);

    expect(await history(id)).toEqual([seededAdded]);
  });

  it("leaves none to Archive an Archived Account, Restore one in use, or edit an Archived one", async () => {
    const { id: archived, ...dunmore } = seededAccount("Dunmore Estates");
    const { id: live } = seededAccount("Evergreen Maintenance");
    await data.archiveAccount(archived);

    await data.archiveAccount(archived);
    await data.restoreAccount(live);
    expect(
      await data.editAccount(archived, {
        ...dunmore,
        seats: 1,
      } as AccountInput),
    ).toEqual({ ok: false, failure: "archived" });

    expect((await history(archived)).map(({ kind }) => kind)).toEqual([
      "archived",
      "added",
    ]);
    expect(await history(live)).toEqual([seededAdded]);
  });

  it("leaves none for a write that rolls back after it's recorded", async () => {
    const { id, ...fairway } = seededAccount("Fairway Lettings");
    // Refuses every Event, so the write fails as it adds its Event to the
    // outbox, after its Change.
    await sql`alter table outbox add constraint refuse_all check (false) not valid`.execute(
      owner,
    );
    try {
      await expect(
        data.editAccount(id, { ...fairway, seats: 1 } as AccountInput),
      ).rejects.toThrow(/refuse_all/);
    } finally {
      await sql`alter table outbox drop constraint refuse_all`.execute(owner);
    }

    expect(await history(id)).toEqual([seededAdded]);
    expect(await data.findAccount(id)).toMatchObject({ seats: fairway.seats });
  });

  it("leaves none when a Worker joins or leaves the Account", async () => {
    const { id } = seededAccount("Granite & Co");
    const worker: WorkerRecord = {
      id: "01KH00000000000000000000W9",
      name: "Mia Novak",
      role: "Painter",
      location: "York",
      status: "Active",
      email: "mia.novak@example.com",
      country: "GB",
      startDate: "2026-02-02",
      accountId: id,
      archived: false,
      version: 1,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: alice,
    };

    await receive(db, {
      source: "poc.worker",
      detailType: "Worker added",
      detail: { id: "01KH0000000000000000000EW1", by: alice, worker },
    });
    await receive(db, {
      source: "poc.worker",
      detailType: "Worker changed",
      detail: {
        id: "01KH0000000000000000000EW2",
        by: alice,
        worker: { ...worker, accountId: null, version: 2 },
      },
    });

    const { workers } = await data.listAccountWorkers(id);
    expect(workers.map(({ id }) => id)).not.toContain(worker.id);
    expect(await history(id)).toEqual([seededAdded]);
  });
});
