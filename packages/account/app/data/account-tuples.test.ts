// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { accountTuples } from "./account-tuples.server.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData, moveEmail } from "./accounts.server.ts";

// Its own database, so the tuple outbox here is this file's alone.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const writer = fakeWriter();
const data = createAccountData(db, alice, memoryPublisher(), writer);

let n = 0;
function input(fields: Partial<AccountInput> = {}): AccountInput {
  n += 1;
  return {
    name: `Novak Painting ${n}`,
    country: "GB",
    region: null,
    plan: "Team",
    status: "Active",
    ownerEmail: `mia${n}@novak.test`,
    customerSince: "2026-02-02",
    seats: 12,
    ...fields,
  };
}

async function added(fields: Partial<AccountInput> = {}) {
  const account = input(fields);
  const result = await data.addAccount(account);
  if (!result.ok) throw new Error("not added");
  return { id: result.value.id, input: account };
}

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
const coveredIn = (id: string, code: string) => ({
  user: `coverage:${code}`,
  relation: "coverage",
  object: `account:${id}`,
});
const member = (email: string) => ({
  user: `user:${email}`,
  relation: "member",
  object: "app:account",
});

const outbox = () => db.selectFrom("tupleOutbox").select("recordId").execute();

function watchingWriter() {
  const seen: unknown[][] = [];
  const publisher = memoryPublisher();
  const publish = publisher.publish.bind(publisher);
  publisher.publish = async (events) => {
    seen.push([...writer.written]);
    return publish(events);
  };
  return { publisher, seen };
}

beforeEach(async () => {
  // What the seed left, written before each test, so each sees only its own.
  await drainTupleOutbox(db, writer, accountTuples);
  writer.clear();
  writer.failing = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Account's writes write its tuples", () => {
  it("writes a new Account's platform, owner and coverage, and its Owner's membership", async () => {
    const { id, input: novak } = await added();

    expect(writer.written).toEqual(
      expect.arrayContaining([
        platform(id),
        ownerOf(id, novak.ownerEmail),
        coveredIn(id, "GB"),
        member(novak.ownerEmail),
      ]),
    );
    expect(writer.written).toHaveLength(4);
    expect(writer.deleted).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it("knows an Owner by their lowercased, trimmed email", async () => {
    const { id } = await added({ ownerEmail: " Ada.Byron@Example.COM" });

    expect(writer.written).toContainEqual(ownerOf(id, "ada.byron@example.com"));
    expect(writer.written).toContainEqual(member("ada.byron@example.com"));
  });

  it("moves the owner on an Owner change, and the old Owner's membership with their last Account", async () => {
    const { id, input: novak } = await added();
    writer.clear();

    await data.editAccount(id, { ...novak, ownerEmail: "ola@berg.test" });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        ownerOf(id, "ola@berg.test"),
        member("ola@berg.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf(id, novak.ownerEmail),
        member(novak.ownerEmail),
      ]),
    );
    expect(writer.deleted).toHaveLength(2);
  });

  it("writes nothing for an edit that leaves the Owner, Country and Region alone", async () => {
    const { id, input: novak } = await added();
    writer.clear();

    await data.editAccount(id, { ...novak, seats: 40 });

    expect(writer.written).toEqual([]);
    expect(writer.deleted).toEqual([]);
  });

  it("writes nothing on Archive and restore", async () => {
    const { id } = await added();
    writer.clear();

    await data.archiveAccount(id);
    await data.restoreAccount(id);

    expect(writer.written).toEqual([]);
    expect(writer.deleted).toEqual([]);
  });

  it("moves the owner and membership on an Email change", async () => {
    const { id, input: novak } = await added();
    writer.clear();

    await moveEmail(db, memoryPublisher(), writer, {
      from: novak.ownerEmail,
      to: "mia@new.test",
    });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        ownerOf(id, "mia@new.test"),
        member("mia@new.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf(id, novak.ownerEmail),
        member(novak.ownerEmail),
      ]),
    );
  });

  it("moves a member's roles and Account App membership on an Email change to another domain", async () => {
    const { id } = await added();
    await data.addMember(id, {
      email: `pam${n}@novak.test`,
      roles: ["payroll_manager", "workforce_manager"],
    });
    const pam = `pam${n}@novak.test`;
    writer.clear();

    await moveEmail(db, memoryPublisher(), writer, {
      from: pam,
      to: "pam@elsewhere.test",
    });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        role(id, "payroll_manager", "pam@elsewhere.test"),
        role(id, "workforce_manager", "pam@elsewhere.test"),
        accountMember("pam@elsewhere.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        role(id, "payroll_manager", pam),
        role(id, "workforce_manager", pam),
        accountMember(pam),
      ]),
    );
  });

  it("writes an Owner change's tuples before announcing it, so Worker clears its lists after FGA has them", async () => {
    const { id, input: novak } = await added();
    const { publisher, seen } = watchingWriter();
    const announcing = createAccountData(db, alice, publisher, writer);
    writer.clear();

    await announcing.editAccount(id, { ...novak, ownerEmail: "ola@berg.test" });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toContainEqual(ownerOf(id, "ola@berg.test"));
  });

  it("writes an Email change's tuples before announcing it", async () => {
    const { id, input: novak } = await added();
    const { publisher, seen } = watchingWriter();
    writer.clear();

    await moveEmail(db, publisher, writer, {
      from: novak.ownerEmail,
      to: "mia@first.test",
    });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toContainEqual(ownerOf(id, "mia@first.test"));
  });

  it("keeps an Owner's membership until their last Account goes, Archived ones included", async () => {
    const shared = "two@accounts.test";
    const first = await added({ ownerEmail: shared });
    const second = await added({ ownerEmail: shared });
    await data.archiveAccount(second.id);
    writer.clear();

    await data.editAccount(first.id, {
      ...first.input,
      ownerEmail: "ola@berg.test",
    });

    expect(writer.deleted).toEqual([ownerOf(first.id, shared)]);
    expect(writer.written).toContainEqual(member(shared));
    writer.clear();

    await data.restoreAccount(second.id);
    await data.editAccount(second.id, {
      ...second.input,
      ownerEmail: "ola@berg.test",
    });

    expect(writer.deleted).toEqual(
      expect.arrayContaining([ownerOf(second.id, shared), member(shared)]),
    );
    expect(writer.written).not.toContainEqual(member(shared));
  });

  it("still saves when the drain fails, leaving the outbox for the sweep", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    writer.failing = true;

    const { id, input: novak } = await added();

    expect(await data.findAccount(id)).toMatchObject({
      ownerEmail: novak.ownerEmail,
    });
    expect(error).toHaveBeenCalled();
    expect(await outbox()).toEqual([{ recordId: id }]);

    writer.failing = false;
    await drainTupleOutbox(db, writer, accountTuples);
    expect(writer.written).toContainEqual(ownerOf(id, novak.ownerEmail));
    expect(await outbox()).toEqual([]);
  });

  it("rewrites today's Owner from a stale row", async () => {
    const { id, input: novak } = await added();
    await data.editAccount(id, { ...novak, ownerEmail: "ola@berg.test" });
    writer.clear();
    await owner
      .insertInto("tupleOutbox")
      .values({
        recordId: id,
        before: null,
        after: JSON.stringify({ ownerEmail: novak.ownerEmail }),
      })
      .execute();

    await drainTupleOutbox(db, writer, accountTuples);

    expect(writer.written).toContainEqual(ownerOf(id, "ola@berg.test"));
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf(id, novak.ownerEmail),
        member(novak.ownerEmail),
      ]),
    );
  });
});

describe("Account's writes link it to its Country's and Region's coverage", () => {
  it("links a new Account with a Region to both", async () => {
    const { id } = await added({ country: "GB", region: "GB-SCT" });

    expect(writer.written).toEqual(
      expect.arrayContaining([coveredIn(id, "GB"), coveredIn(id, "GB-SCT")]),
    );
  });

  it("moves both links on a change of Country", async () => {
    const { id, input: novak } = await added({ region: "GB-SCT" });
    writer.clear();

    await data.editAccount(id, { ...novak, country: "ES", region: "ES-CT" });

    expect(writer.written).toEqual(
      expect.arrayContaining([coveredIn(id, "ES"), coveredIn(id, "ES-CT")]),
    );
    expect(writer.deleted).toHaveLength(2);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([coveredIn(id, "GB"), coveredIn(id, "GB-SCT")]),
    );
    expect(await outbox()).toEqual([]);
  });

  it("moves the Region's link alone on a change of Region, and deletes it with the Region", async () => {
    const { id, input: novak } = await added({ region: "GB-SCT" });
    writer.clear();

    await data.editAccount(id, { ...novak, region: "GB-WLS" });

    expect(writer.written).toContainEqual(coveredIn(id, "GB-WLS"));
    expect(writer.deleted).toEqual([coveredIn(id, "GB-SCT")]);
    writer.clear();

    await data.editAccount(id, { ...novak, region: null });

    expect(writer.written).toContainEqual(coveredIn(id, "GB"));
    expect(writer.deleted).toEqual([coveredIn(id, "GB-WLS")]);
  });

  it("keeps the links when the Owner or the members change", async () => {
    const { id, input: novak } = await added({
      region: "GB-SCT",
      ownerEmail: "mia@covered.test",
    });

    await data.addMember(id, {
      email: "pam@covered.test",
      roles: ["payroll_manager"],
    });
    await data.editAccount(id, { ...novak, ownerEmail: "ola@berg.test" });

    expect(writer.deleted).not.toContainEqual(coveredIn(id, "GB"));
    expect(writer.deleted).not.toContainEqual(coveredIn(id, "GB-SCT"));
  });

  it("follows a Country changed by hand, on an Archived Account, as the trigger sees it", async () => {
    const { id } = await added();
    await data.archiveAccount(id);
    writer.clear();

    await owner
      .updateTable("accounts")
      .set({ country: "FR" })
      .where("id", "=", id)
      .execute();
    await drainTupleOutbox(db, writer, accountTuples);

    expect(writer.written).toContainEqual(coveredIn(id, "FR"));
    expect(writer.deleted).toEqual([coveredIn(id, "GB")]);
  });
});

const role = (id: string, relation: string, email: string) => ({
  user: `user:${email}`,
  relation,
  object: `account:${id}`,
});
const accountMember = (email: string) => ({
  user: `user:${email}`,
  relation: "account_member",
  object: "app:account",
});

describe("Account's member changes write its role tuples", () => {
  it("writes a new member's roles on the Account, and their membership of the Account App", async () => {
    const { id } = await added({ ownerEmail: "mia@roles.test" });
    writer.clear();

    await data.addMember(id, {
      email: "Pam@Roles.test",
      roles: ["payroll_manager", "workforce_manager"],
    });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        role(id, "payroll_manager", "pam@roles.test"),
        role(id, "workforce_manager", "pam@roles.test"),
        accountMember("pam@roles.test"),
      ]),
    );
    expect(writer.written).not.toContainEqual(member("pam@roles.test"));
    expect(writer.deleted).not.toContainEqual(accountMember("pam@roles.test"));
    expect(await outbox()).toEqual([]);
  });

  it("writes the roles given and deletes those taken away", async () => {
    const { id } = await added({ ownerEmail: "mia@roles.test" });
    await data.addMember(id, {
      email: "pam@roles.test",
      roles: ["payroll_manager"],
    });
    writer.clear();

    await data.changeMemberRoles(id, {
      email: "pam@roles.test",
      roles: ["workforce_manager"],
    });

    expect(writer.written).toContainEqual(
      role(id, "workforce_manager", "pam@roles.test"),
    );
    expect(writer.written).toContainEqual(accountMember("pam@roles.test"));
    // The App-wide role she never held is deleted too: each drain keeps or
    // deletes every one.
    expect(writer.deleted).toEqual([
      role(id, "payroll_manager", "pam@roles.test"),
      appRole("app:worker", "hr_manager", "pam@roles.test"),
    ]);
  });

  it("deletes a removed member's roles, and their membership with their last Account, Archived ones included", async () => {
    const first = await added({ ownerEmail: "mia@removed.test" });
    const second = await added({ ownerEmail: "ola@removed.test" });
    for (const { id } of [first, second]) {
      await data.addMember(id, {
        email: "pam@removed.test",
        roles: ["payroll_manager"],
      });
    }
    await data.archiveAccount(second.id);
    writer.clear();

    await data.removeMember(first.id, "pam@removed.test");

    expect(writer.deleted).toContainEqual(
      role(first.id, "payroll_manager", "pam@removed.test"),
    );
    expect(writer.deleted).not.toContainEqual(
      accountMember("pam@removed.test"),
    );
    expect(writer.written).toContainEqual(accountMember("pam@removed.test"));
    writer.clear();

    await data.restoreAccount(second.id);
    await data.removeMember(second.id, "pam@removed.test");

    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        role(second.id, "payroll_manager", "pam@removed.test"),
        accountMember("pam@removed.test"),
      ]),
    );
    expect(writer.written).not.toContainEqual(
      accountMember("pam@removed.test"),
    );
  });

  it("moves a member made the Owner from their roles to the owner", async () => {
    const { id, input: novak } = await added({
      ownerEmail: "mia@made-owner.test",
    });
    await data.addMember(id, {
      email: "pam@made-owner.test",
      roles: ["workforce_manager"],
    });
    writer.clear();

    await data.editAccount(id, { ...novak, ownerEmail: "pam@made-owner.test" });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        ownerOf(id, "pam@made-owner.test"),
        member("pam@made-owner.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf(id, "mia@made-owner.test"),
        member("mia@made-owner.test"),
        role(id, "workforce_manager", "pam@made-owner.test"),
        accountMember("pam@made-owner.test"),
      ]),
    );
    expect(writer.written).not.toContainEqual(
      accountMember("mia@made-owner.test"),
    );
  });

  it("keeps the roles of members when the Owner changes", async () => {
    const { id, input: novak } = await added({ ownerEmail: "mia@roles.test" });
    await data.addMember(id, {
      email: "pam@roles.test",
      roles: ["payroll_manager"],
    });
    writer.clear();

    await data.editAccount(id, { ...novak, ownerEmail: "ola@berg.test" });

    expect(writer.deleted).not.toContainEqual(
      role(id, "payroll_manager", "pam@roles.test"),
    );
    expect(writer.deleted).not.toContainEqual(accountMember("pam@roles.test"));
  });

  it("writes members' roles from the Account's rows as they are now", async () => {
    const { id } = await added({ ownerEmail: "mia@roles.test" });
    await data.addMember(id, {
      email: "pam@roles.test",
      roles: ["payroll_manager"],
    });
    writer.clear();
    await owner
      .insertInto("tupleOutbox")
      .values({
        recordId: id,
        before: null,
        after: JSON.stringify({
          ownerEmail: "mia@roles.test",
          members: [{ email: "pam@roles.test", roles: ["workforce_manager"] }],
        }),
      })
      .execute();

    await drainTupleOutbox(db, writer, accountTuples);

    expect(writer.written).toContainEqual(
      role(id, "payroll_manager", "pam@roles.test"),
    );
    expect(writer.deleted).toContainEqual(
      role(id, "workforce_manager", "pam@roles.test"),
    );
    expect(writer.deleted).not.toContainEqual(
      role(id, "payroll_manager", "pam@roles.test"),
    );
  });

  it("enqueues a change to members made by hand, as the trigger sees it", async () => {
    const { id } = await added({ ownerEmail: "mia@roles.test" });
    writer.clear();

    await owner
      .insertInto("accountMembers")
      .values({
        accountId: id,
        email: "wes@roles.test",
        roles: ["workforce_manager"],
      })
      .execute();
    await drainTupleOutbox(db, writer, accountTuples);

    expect(writer.written).toEqual(
      expect.arrayContaining([
        role(id, "workforce_manager", "wes@roles.test"),
        accountMember("wes@roles.test"),
      ]),
    );
  });
});

const workforceManager = (email: string) => ({
  user: `user:${email}`,
  relation: "workforce_manager",
  object: "app:worker",
});

describe("Workforce managers' membership of the Worker App", () => {
  it("is written for a Workforce manager, and not for a Payroll manager", async () => {
    const { id } = await added({ ownerEmail: "mia@workforce.test" });
    writer.clear();

    await data.addMember(id, {
      email: "wes@workforce.test",
      roles: ["workforce_manager"],
    });
    await data.addMember(id, {
      email: "pam@workforce.test",
      roles: ["payroll_manager"],
    });

    expect(writer.written).toContainEqual(
      workforceManager("wes@workforce.test"),
    );
    expect(writer.written).not.toContainEqual(
      workforceManager("pam@workforce.test"),
    );
    expect(writer.written).not.toContainEqual({
      user: "user:wes@workforce.test",
      relation: "member",
      object: "app:worker",
    });
  });

  it("goes when the role is taken away, though they stay a member", async () => {
    const { id } = await added({ ownerEmail: "mia@workforce.test" });
    await data.addMember(id, {
      email: "max@workforce.test",
      roles: ["payroll_manager", "workforce_manager"],
    });
    writer.clear();

    await data.changeMemberRoles(id, {
      email: "max@workforce.test",
      roles: ["payroll_manager"],
    });

    expect(writer.deleted).toContainEqual(
      workforceManager("max@workforce.test"),
    );
    expect(writer.written).toContainEqual(accountMember("max@workforce.test"));
  });

  it("stays while they're a Workforce manager of another Account, Archived ones included", async () => {
    const first = await added({ ownerEmail: "mia@workforce.test" });
    const second = await added({ ownerEmail: "ola@workforce.test" });
    for (const { id } of [first, second]) {
      await data.addMember(id, {
        email: "wendy@workforce.test",
        roles: ["workforce_manager"],
      });
    }
    await data.archiveAccount(second.id);
    writer.clear();

    await data.removeMember(first.id, "wendy@workforce.test");

    expect(writer.written).toContainEqual(
      workforceManager("wendy@workforce.test"),
    );
    expect(writer.deleted).not.toContainEqual(
      workforceManager("wendy@workforce.test"),
    );
    writer.clear();

    await data.restoreAccount(second.id);
    await data.removeMember(second.id, "wendy@workforce.test");

    expect(writer.deleted).toContainEqual(
      workforceManager("wendy@workforce.test"),
    );
  });
});

const appRole = (object: string, relation: string, email: string) => ({
  user: `user:${email}`,
  relation,
  object,
});
const payrollApps = (email: string) => [
  appRole("app:entities", "payroll_manager", email),
  appRole("app:payroll", "payroll_manager", email),
  appRole("app:files", "payroll_manager", email),
];

describe("HR managers' membership of the Worker App", () => {
  const hrManager = (email: string) =>
    appRole("app:worker", "hr_manager", email);

  it("is written beside their role on the Account, never as a Workforce manager's, and opens none of Entities, Payroll and Files", async () => {
    const { id } = await added({ ownerEmail: "mia@hr.test" });
    writer.clear();

    await data.addMember(id, { email: "hope@hr.test", roles: ["hr_manager"] });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        role(id, "hr_manager", "hope@hr.test"),
        accountMember("hope@hr.test"),
        hrManager("hope@hr.test"),
      ]),
    );
    for (const tuple of [
      role(id, "workforce_manager", "hope@hr.test"),
      workforceManager("hope@hr.test"),
      ...payrollApps("hope@hr.test"),
    ]) {
      expect(writer.written).not.toContainEqual(tuple);
    }
  });

  it("goes with the role, and leaves what they have as a Workforce manager", async () => {
    const { id } = await added({ ownerEmail: "mia@hr.test" });
    await data.addMember(id, {
      email: "hal@hr.test",
      roles: ["workforce_manager", "hr_manager"],
    });
    writer.clear();

    await data.changeMemberRoles(id, {
      email: "hal@hr.test",
      roles: ["workforce_manager"],
    });

    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        role(id, "hr_manager", "hal@hr.test"),
        hrManager("hal@hr.test"),
      ]),
    );
    expect(writer.deleted).not.toContainEqual(workforceManager("hal@hr.test"));
  });
});

describe("Payroll managers' Entities, Payroll and Files", () => {
  it("gives a new Payroll manager Entities, Payroll and Files, and a Workforce manager none of them", async () => {
    const { id } = await added({ ownerEmail: "mia@apps.test" });
    writer.clear();

    await data.addMember(id, {
      email: "pam@apps.test",
      roles: ["payroll_manager"],
    });
    await data.addMember(id, {
      email: "wes@apps.test",
      roles: ["workforce_manager"],
    });

    expect(writer.written).toEqual(
      expect.arrayContaining(payrollApps("pam@apps.test")),
    );
    for (const tuple of payrollApps("wes@apps.test")) {
      expect(writer.written).not.toContainEqual(tuple);
    }
  });

  it("takes them away with the role", async () => {
    const { id } = await added({ ownerEmail: "mia@apps-taken.test" });
    await data.addMember(id, {
      email: "pam@apps-taken.test",
      roles: ["payroll_manager", "workforce_manager"],
    });
    writer.clear();

    await data.changeMemberRoles(id, {
      email: "pam@apps-taken.test",
      roles: ["workforce_manager"],
    });

    expect(writer.deleted).toEqual(
      expect.arrayContaining(payrollApps("pam@apps-taken.test")),
    );
  });

  it("keeps them while the User is a Payroll manager of another Account, Archived ones included", async () => {
    const first = await added({ ownerEmail: "mia@apps-kept.test" });
    const second = await added({ ownerEmail: "ola@apps-kept.test" });
    for (const { id } of [first, second]) {
      await data.addMember(id, {
        email: "pam@apps-kept.test",
        roles: ["payroll_manager"],
      });
    }
    await data.archiveAccount(second.id);
    writer.clear();

    await data.removeMember(first.id, "pam@apps-kept.test");

    expect(writer.written).toEqual(
      expect.arrayContaining(payrollApps("pam@apps-kept.test")),
    );
    for (const tuple of payrollApps("pam@apps-kept.test")) {
      expect(writer.deleted).not.toContainEqual(tuple);
    }
  });
});
