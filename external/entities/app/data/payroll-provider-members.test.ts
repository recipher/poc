// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { entitiesTuples } from "./entities-tuples.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { receive } from "./receive.server.ts";

// The cases add Payroll providers and members, so they get their own
// database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@ours.test" };
const ownDomains = ["ours.test"];
const writer = fakeWriter();
let publisher = memoryPublisher<EntitiesEvent>();
/** The day it is, which cases move on. */
let day = "2026-12-28";
const dataWith = (domains: string[]) =>
  createEntitiesData(db, alice, publisher, {
    writer,
    ownDomains: domains,
    today: () => day,
  });
let data = dataWith(ownDomains);

beforeEach(async () => {
  day = "2026-12-28";
  await drainTupleOutbox(db, writer, entitiesTuples);
  writer.clear();
  publisher = memoryPublisher<EntitiesEvent>();
  data = dataWith(ownDomains);
});

const endsOn = "2027-06-28";
const until = (endsOn: string, ...emails: string[]) =>
  emails.map((email) => ({ email, endsOn }));

/**
 * Adds a Payroll provider with `members`, External at `domains` unless
 * `kind` says otherwise, forgetting what that wrote.
 */
async function providerOf(
  members: string[] = [],
  {
    kind = "external" as "external" | "internal",
    domains = ["paytech.test"],
  } = {},
) {
  const name = `Payroll ${newId()}`;
  const input = { name, kind, country: "IE", region: null } as const;
  const added = await data.addPayrollProvider(input);
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  for (const domain of kind === "external" ? domains : []) {
    const listed = await data.addPayrollProviderDomain(id, domain);
    if (!listed.ok) throw new Error(listed.failure);
  }
  for (const email of members) {
    const result = await data.addPayrollProviderMember(id, email);
    if (!result.ok) throw new Error(result.failure);
  }
  writer.clear();
  publisher.published.length = 0;
  return { id, input };
}

const membership = (id: string) => data.findPayrollProviderMembership(id);
const changesOf = async (id: string) =>
  (await data.listPayrollProviderChanges(id)).changes;

const member = (id: string, email: string) => ({
  user: `user:${email}`,
  relation: "member",
  object: `payroll_provider:${id}`,
});
const inApp = (app: string, email: string) => ({
  user: `user:${email}`,
  relation: "payroll_provider_member",
  object: `app:${app}`,
});
/** Everything being a member of `id`, and no other provider, gives `email`. */
const access = (id: string, email: string) => [
  member(id, email),
  inApp("files", email),
  inApp("entities", email),
];

describe("a Payroll provider's email domains", () => {
  it("are listed on an External one, lowercased and in order, as a Change by the User", async () => {
    const { id } = await providerOf([], { domains: ["zed.test"] });

    const added = await data.addPayrollProviderDomain(id, " @PayTech.test ");

    expect(added).toEqual({ ok: true, value: [] });
    expect((await membership(id)).domains).toEqual([
      "paytech.test",
      "zed.test",
    ]);
    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      by: alice,
      before: { domains: ["zed.test"] },
      after: { domains: ["paytech.test", "zed.test"] },
    });
  });

  it("keep a Copy's version up, but aren't announced", async () => {
    const { id } = await providerOf();

    await data.addPayrollProviderDomain(id, "zed.test");

    expect(publisher.published).toMatchObject([
      {
        detailType: "Payroll provider changed",
        detail: { payrollProvider: { id, version: 3, members: [] } },
      },
    ]);
    expect(JSON.stringify(publisher.published)).not.toContain("zed.test");
  });

  it("can't be ours, one listed already, or any while the stage names none of ours", async () => {
    const { id } = await providerOf();

    expect(await data.addPayrollProviderDomain(id, "Ours.test")).toEqual({
      ok: false,
      failure: "ownDomain",
    });
    expect(await data.addPayrollProviderDomain(id, "paytech.test")).toEqual({
      ok: false,
      failure: "alreadyListed",
    });
    expect(await dataWith([]).addPayrollProviderDomain(id, "zed.test")).toEqual(
      { ok: false, failure: "ownDomainsUnknown" },
    );
    expect((await membership(id)).domains).toEqual(["paytech.test"]);
  });

  it("are none of an Internal one's, nor changed on an Archived one", async () => {
    const internal = await providerOf([], { kind: "internal" });
    expect(
      await data.addPayrollProviderDomain(internal.id, "paytech.test"),
    ).toEqual({ ok: false, failure: "internal" });

    const { id } = await providerOf();
    await data.archivePayrollProvider(id);
    const refused = { ok: false, failure: "archived" };
    expect(await data.addPayrollProviderDomain(id, "zed.test")).toEqual(
      refused,
    );
    expect(await data.removePayrollProviderDomain(id, "paytech.test")).toEqual(
      refused,
    );
  });

  it("end the memberships at one that's taken off, in the same Change, and no others", async () => {
    const { id } = await providerOf(
      ["perry@paytech.test", "greta@paytech.test", "zoe@mail.paytech.test"],
      { domains: ["paytech.test", "mail.paytech.test"] },
    );

    await data.removePayrollProviderDomain(id, "paytech.test");

    const left = until(endsOn, "zoe@mail.paytech.test");
    expect(await membership(id)).toEqual({
      domains: ["mail.paytech.test"],
      members: left,
    });
    expect((await changesOf(id))[0]).toMatchObject({
      by: alice,
      before: {
        domains: ["mail.paytech.test", "paytech.test"],
        members: [
          ...until(endsOn, "greta@paytech.test", "perry@paytech.test"),
          ...left,
        ],
      },
      after: { domains: ["mail.paytech.test"], members: left },
    });
    expect(writer.deleted).toHaveLength(6);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ...access(id, "perry@paytech.test"),
        ...access(id, "greta@paytech.test"),
      ]),
    );
  });
});

describe("addPayrollProviderMember", () => {
  it("adds a member for 6 months, as a Change by the User, announced with the day it ends", async () => {
    const { id } = await providerOf();

    const added = await data.addPayrollProviderMember(
      id,
      " Perry1@PayTech.test ",
    );

    const members = until(endsOn, "perry1@paytech.test");
    expect(added).toEqual({ ok: true, value: members });
    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      by: alice,
      before: { members: [] },
      after: { members },
    });
    expect(publisher.published).toMatchObject([
      {
        detailType: "Payroll provider changed",
        detail: {
          by: alice,
          payrollProvider: { id, members, version: 3 },
          before: { members: [] },
        },
      },
    ]);
    expect(writer.written).toEqual(
      expect.arrayContaining(access(id, "perry1@paytech.test")),
    );
  });

  it("takes only an email at a listed domain, each matched whole", async () => {
    const { id } = await providerOf();

    for (const email of ["perry@ours.test", "perry@mail.paytech.test"]) {
      expect(await data.addPayrollProviderMember(id, email)).toEqual({
        ok: false,
        failure: "otherDomain",
        domains: ["paytech.test"],
      });
    }
    expect(publisher.published).toEqual([]);
  });

  it("takes only an email at our own domains on an Internal one", async () => {
    const { id } = await providerOf(["ian@ours.test"], { kind: "internal" });

    expect((await membership(id)).members).toEqual(
      until(endsOn, "ian@ours.test"),
    );
    expect(
      await data.addPayrollProviderMember(id, "perry@paytech.test"),
    ).toEqual({ ok: false, failure: "otherDomain", domains: ownDomains });
  });

  it("refuses a member already, an Archived provider, and one there isn't", async () => {
    const { id } = await providerOf(["perry@paytech.test"]);
    const add = (to: string) =>
      data.addPayrollProviderMember(to, "Perry@paytech.test");

    expect(await add(id)).toEqual({ ok: false, failure: "alreadyMember" });
    await data.archivePayrollProvider(id);
    expect(await add(id)).toEqual({ ok: false, failure: "archived" });
    expect(await add(newId())).toEqual({ ok: false, failure: "notFound" });
    expect(await add("nonsense")).toEqual({ ok: false, failure: "notFound" });
  });
});

describe("renewPayrollProviderMembers", () => {
  it("renews one membership, or all of them at once, to 6 months from today", async () => {
    const { id } = await providerOf([
      "greta@paytech.test",
      "perry@paytech.test",
    ]);
    day = "2027-03-01";

    await data.renewPayrollProviderMembers(id, "perry@paytech.test");

    expect((await membership(id)).members).toEqual([
      ...until(endsOn, "greta@paytech.test"),
      ...until("2027-09-01", "perry@paytech.test"),
    ]);
    day = "2027-03-31";

    expect(await data.renewPayrollProviderMembers(id)).toEqual({
      ok: true,
      value: until("2027-09-30", "greta@paytech.test", "perry@paytech.test"),
    });
    const changes = await changesOf(id);
    expect(changes[0]).toMatchObject({ kind: "edited", by: alice });
    expect(publisher.published).toHaveLength(2);

    // Already renewed today: nothing changes.
    await data.renewPayrollProviderMembers(id);
    expect(await changesOf(id)).toHaveLength(changes.length);
  });

  it("refuses someone who isn't a member, and an Archived provider", async () => {
    const { id } = await providerOf(["perry@paytech.test"]);

    expect(
      await data.renewPayrollProviderMembers(id, "greta@paytech.test"),
    ).toEqual({ ok: false, failure: "notMember" });
    await data.archivePayrollProvider(id);
    expect(await data.renewPayrollProviderMembers(id)).toEqual({
      ok: false,
      failure: "archived",
    });
  });
});

describe("removePayrollProviderMember", () => {
  it("removes a member, who keeps the Apps while another provider has them", async () => {
    const email = "perry2@paytech.test";
    const first = await providerOf([email]);
    const second = await providerOf([email]);

    await data.removePayrollProviderMember(first.id, email);

    expect((await membership(first.id)).members).toEqual([]);
    expect(writer.deleted).toEqual([member(first.id, email)]);
    writer.clear();

    await data.removePayrollProviderMember(second.id, email);

    expect(writer.deleted).toHaveLength(3);
    expect(writer.deleted).toEqual(
      expect.arrayContaining(access(second.id, email)),
    );
    expect(await data.removePayrollProviderMember(second.id, email)).toEqual({
      ok: false,
      failure: "notMember",
    });
  });

  it("starts again from the day they're added back", async () => {
    const { id } = await providerOf(["perry@paytech.test"]);
    await data.removePayrollProviderMember(id, "perry@paytech.test");
    day = "2027-01-15";

    await data.addPayrollProviderMember(id, "perry@paytech.test");

    expect((await membership(id)).members).toEqual(
      until("2027-07-15", "perry@paytech.test"),
    );
  });
});

describe("archiving a Payroll provider", () => {
  it("takes its members' access away at once, keeping them, and restoring gives it back", async () => {
    const emails = ["greta3@paytech.test", "perry3@paytech.test"];
    const { id } = await providerOf(emails);
    const all = emails.flatMap((email) => access(id, email));

    await data.archivePayrollProvider(id);

    expect(writer.deleted).toHaveLength(6);
    expect(writer.deleted).toEqual(expect.arrayContaining(all));
    expect((await membership(id)).members).toEqual(until(endsOn, ...emails));
    writer.clear();

    await data.restorePayrollProvider(id);

    expect(writer.deleted).toEqual([]);
    expect(writer.written).toEqual(expect.arrayContaining(all));
  });

  it("keeps the Apps for a member of another provider", async () => {
    const email = "perry4@paytech.test";
    const { id } = await providerOf([email]);
    await providerOf([email]);

    await data.archivePayrollProvider(id);

    expect(writer.deleted).toEqual([member(id, email)]);
  });

  it("brings back only the memberships that haven't ended, though the daily job hasn't run", async () => {
    const { id } = await providerOf(["greta5@paytech.test"]);
    day = "2027-01-28";
    await data.addPayrollProviderMember(id, "perry5@paytech.test");
    await data.archivePayrollProvider(id);
    writer.clear();
    day = endsOn;

    await data.restorePayrollProvider(id);

    expect((await membership(id)).members).toEqual(
      until("2027-07-28", "perry5@paytech.test"),
    );
    expect(writer.written).not.toContainEqual(
      member(id, "greta5@paytech.test"),
    );
    const [restored, ended] = await changesOf(id);
    expect(restored).toMatchObject({ kind: "restored", by: alice });
    expect(ended).toMatchObject({ by: SYSTEM, reason: "Not renewed" });
  });

  it("lets a member be removed meanwhile", async () => {
    const { id } = await providerOf(["perry@paytech.test"]);
    await data.archivePayrollProvider(id);

    await data.removePayrollProviderMember(id, "perry@paytech.test");

    expect((await membership(id)).members).toEqual([]);
  });
});

describe("changing a Payroll provider's kind", () => {
  it("is refused while it has members, saying how many", async () => {
    const { id, input } = await providerOf(["perry@paytech.test"]);

    expect(
      await data.editPayrollProvider(id, { ...input, kind: "internal" }),
    ).toEqual({ ok: false, failure: "hasMembers", members: 1 });
    expect(await data.findPayrollProvider(id)).toMatchObject({
      kind: "external",
    });
  });

  it("drops the domains of one made Internal", async () => {
    const { id, input } = await providerOf();

    await data.editPayrollProvider(id, { ...input, kind: "internal" });

    expect((await membership(id)).domains).toEqual([]);
    expect((await changesOf(id))[0]).toMatchObject({
      before: { kind: "external", domains: ["paytech.test"] },
      after: { kind: "internal", domains: [] },
    });
  });
});

describe("Email changed", () => {
  const changeEmail = (from: string, to: string, domains = ownDomains) =>
    receive(
      db,
      {
        source: "poc.settings",
        detailType: "Email changed",
        detail: {
          id: newId(),
          userId: "auth0|perry",
          from,
          to,
          at: "2026-12-28T10:00:00Z",
        },
      },
      { publisher, writer, ownDomains: domains },
    );

  it("moves the membership to a new email at a listed domain, ending the same day, as a Change by System", async () => {
    const { id } = await providerOf(["perry6@paytech.test"], {
      domains: ["paytech.test", "paytech.example"],
    });

    await changeEmail("perry6@paytech.test", "perry6@paytech.example");

    const members = until(endsOn, "perry6@paytech.example");
    expect((await membership(id)).members).toEqual(members);
    expect((await changesOf(id))[0]).toMatchObject({
      by: SYSTEM,
      reason: "Email change",
      before: { members: until(endsOn, "perry6@paytech.test") },
      after: { members },
    });
    expect(writer.written).toEqual(
      expect.arrayContaining(access(id, "perry6@paytech.example")),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining(access(id, "perry6@paytech.test")),
    );
  });

  it("ends it where that provider doesn't list the new domain, though another does", async () => {
    const email = "perry7@paytech.test";
    const lists = await providerOf([email], {
      domains: ["paytech.test", "zed.test"],
    });
    const doesnt = await providerOf([email]);
    await data.archivePayrollProvider(doesnt.id);

    await changeEmail(email, "perry7@zed.test");
    // Heard again, it changes nothing.
    await changeEmail(email, "perry7@zed.test");

    expect((await membership(lists.id)).members).toEqual(
      until(endsOn, "perry7@zed.test"),
    );
    expect((await membership(doesnt.id)).members).toEqual([]);
    expect((await changesOf(doesnt.id))[0]).toMatchObject({
      by: SYSTEM,
      after: { members: [] },
    });
  });

  it("moves an Internal provider's member within our own domains, beside their Operations team", async () => {
    const { id } = await providerOf(["ian8@ours.test"], { kind: "internal" });
    const team = await data.addOperationsTeam({
      name: `Team ${newId()}`,
      kind: "payroll",
      country: "GB",
      region: null,
    });
    if (!team.ok) throw new Error(team.failure);
    await data.addOperationsTeamMember(team.value.id, "ian8@ours.test");

    await changeEmail("ian8@ours.test", "ian@paytech.test");

    expect((await membership(id)).members).toEqual([]);
    expect(await data.listOperationsTeamMembers(team.value.id)).toEqual([]);
  });

  it("fails, so it's tried again, for an Internal provider's when the stage names no domain of ours", async () => {
    const { id } = await providerOf(["ian9@ours.test"], { kind: "internal" });

    await expect(
      changeEmail("ian9@ours.test", "ian99@ours.test", []),
    ).rejects.toThrow("OWN_EMAIL_DOMAINS");

    expect((await membership(id)).members).toHaveLength(1);
  });
});
