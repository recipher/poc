// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox, listCache } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { sql } from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TeamKind } from "../lib/operations-teams.ts";
import { entitiesTuples } from "./entities-tuples.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@ours.test" };
const ownDomains = ["ours.test", "ours.example"];
const writer = fakeWriter();
let publisher = memoryPublisher<EntitiesEvent>();
let data = createEntitiesData(db, alice, publisher, { writer, ownDomains });

beforeEach(async () => {
  writer.failing = false;
  await drainTupleOutbox(db, writer, entitiesTuples);
  writer.clear();
  publisher = memoryPublisher<EntitiesEvent>();
  data = createEntitiesData(db, alice, publisher, { writer, ownDomains });
});

const teamOf = (...members: string[]) => teamOfKind("payroll", ...members);

async function teamOfKind(kind: TeamKind, ...members: string[]) {
  const added = await data.addOperationsTeam({
    name: `Team ${newId()}`,
    kind,
    country: "GB",
    region: null,
  });
  if (!added.ok) throw new Error(added.failure);
  for (const email of members) {
    const result = await data.addOperationsTeamMember(added.value.id, email);
    if (!result.ok) throw new Error(result.failure);
  }
  writer.clear();
  publisher.published.length = 0;
  return added.value.id;
}

const emails = (...all: string[]) => all.map((email) => ({ email }));
const membersOf = (id: string) => data.listOperationsTeamMembers(id);
const changesOf = async (id: string) =>
  (await data.listOperationsTeamChanges(id)).changes;

const platform = (id: string) => ({
  user: "platform:poc",
  relation: "platform",
  object: `operations_team:${id}`,
});
const member = (id: string, email: string) => ({
  user: `user:${email}`,
  relation: "member",
  object: `operations_team:${id}`,
});
const apps = (email: string) =>
  ["app:files", "app:entities", "app:track"].map((object) => ({
    user: `user:${email}`,
    relation: "operations_member",
    object,
  }));

const changedAt = "2026-12-28T10:00:00Z";
const changeEmail = (from: string, to: string) =>
  receive(
    db,
    {
      source: "poc.settings",
      detailType: "Email changed",
      detail: { id: newId(), userId: "auth0|pam", from, to, at: changedAt },
    },
    { publisher, writer, ownDomains },
  );

describe("addOperationsTeamMember", () => {
  it("adds a member by their email, trimmed and lowercased, as a Change by the User", async () => {
    const id = await teamOf("zoe@ours.test");

    const added = await data.addOperationsTeamMember(id, " Pam@Ours.TEST ");

    const members = emails("pam@ours.test", "zoe@ours.test");
    expect(added).toEqual({ ok: true, value: members });
    expect(await membersOf(id)).toEqual(members);
    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      version: 3,
      by: alice,
      before: { members: emails("zoe@ours.test") },
      after: { members },
    });
  });

  it("lets an Administrator add themselves, kept in the team's History", async () => {
    const id = await teamOf();

    await data.addOperationsTeamMember(id, alice.email);

    expect((await changesOf(id))[0]).toMatchObject({
      by: alice,
      after: { members: emails(alice.email) },
    });
  });

  it.each([
    "pam@elsewhere.test",
    // Neither a subdomain nor a look-alike is one of ours.
    "pam@mail.ours.test",
    "pam@notours.test",
  ])("refuses %s, at none of our own domains", async (email) => {
    const id = await teamOf();

    expect(await data.addOperationsTeamMember(id, email)).toEqual({
      ok: false,
      failure: "otherDomain",
      domains: ownDomains,
    });

    expect(await membersOf(id)).toEqual([]);
    expect(writer.written).toEqual([]);
    expect(publisher.published).toEqual([]);
  });

  it("refuses someone who's already a member", async () => {
    const id = await teamOf("pam@ours.test");

    expect(await data.addOperationsTeamMember(id, "PAM@ours.test")).toEqual({
      ok: false,
      failure: "alreadyMember",
    });
    expect(await changesOf(id)).toHaveLength(2);
  });

  it("refuses an Archived team, and one there isn't", async () => {
    const id = await teamOf();
    await data.archiveOperationsTeam(id);

    expect(await data.addOperationsTeamMember(id, "pam@ours.test")).toEqual({
      ok: false,
      failure: "archived",
    });
    for (const unknown of [newId(), "not-an-id"]) {
      expect(
        await data.addOperationsTeamMember(unknown, "pam@ours.test"),
      ).toEqual({ ok: false, failure: "notFound" });
    }
  });

  it("adds to a restored team, which kept the members it had", async () => {
    const id = await teamOf();
    await data.addOperationsTeamMember(id, "pam@ours.test");
    await data.archiveOperationsTeam(id);
    await data.restoreOperationsTeam(id);

    expect(
      await data.addOperationsTeamMember(id, "quin@ours.test"),
    ).toMatchObject({ ok: true });
    expect(await membersOf(id)).toEqual(
      emails("pam@ours.test", "quin@ours.test"),
    );
  });

  it("adds everyone, whoever else is being added at the same moment", async () => {
    const id = await teamOf();

    await Promise.all(
      ["ann@ours.test", "bea@ours.test", "cat@ours.test"].map((email) =>
        data.addOperationsTeamMember(id, email),
      ),
    );

    expect(await membersOf(id)).toEqual(
      emails("ann@ours.test", "bea@ours.test", "cat@ours.test"),
    );
  });
});

describe("removeOperationsTeamMember", () => {
  it("removes a member, as a Change by the User, who can be added again", async () => {
    const id = await teamOf("pam@ours.test", "zoe@ours.test");

    expect(await data.removeOperationsTeamMember(id, "Pam@ours.test")).toEqual({
      ok: true,
      value: emails("zoe@ours.test"),
    });

    expect((await changesOf(id))[0]).toMatchObject({
      kind: "edited",
      by: alice,
      before: { members: emails("pam@ours.test", "zoe@ours.test") },
      after: { members: emails("zoe@ours.test") },
    });
    await data.addOperationsTeamMember(id, "pam@ours.test");
    expect(await membersOf(id)).toEqual(
      emails("pam@ours.test", "zoe@ours.test"),
    );
  });

  it("removes a member of an Archived team, which keeps the rest", async () => {
    const id = await teamOf("pam@ours.test", "zoe@ours.test");
    await data.archiveOperationsTeam(id);
    expect(await membersOf(id)).toHaveLength(2);

    await data.removeOperationsTeamMember(id, "pam@ours.test");

    expect(await membersOf(id)).toEqual(emails("zoe@ours.test"));
  });

  it("refuses someone who isn't a member", async () => {
    const id = await teamOf();

    expect(await data.removeOperationsTeamMember(id, "pam@ours.test")).toEqual({
      ok: false,
      failure: "notMember",
    });
  });
});

describe("Entities' writes write its Operations teams' tuples", () => {
  it("writes a new team's platform, so Administrators view it in Files", async () => {
    const added = await data.addOperationsTeam({
      name: `Team ${newId()}`,
      kind: "payroll",
      country: "GB",
      region: null,
    });

    expect(writer.written).toEqual([platform(added.ok ? added.value.id : "")]);
    expect(writer.deleted).toEqual([]);
  });

  it("makes a new member one of the team, and of Files, Entities and Track", async () => {
    const id = await teamOf();

    await data.addOperationsTeamMember(id, "pam1@ours.test");

    expect(writer.written).toHaveLength(5);
    expect(writer.written).toEqual(
      expect.arrayContaining([
        platform(id),
        member(id, "pam1@ours.test"),
        ...apps("pam1@ours.test"),
      ]),
    );
  });

  it.each(["hr", "finance", "onboarding", "account"] as const)(
    "makes a new member of a team of the Team kind %s one of the team, but of none of a Payroll team's Apps",
    async (kind) => {
      const id = await teamOfKind(kind);

      await data.addOperationsTeamMember(id, `pam-${kind}@ours.test`);

      expect(writer.written).toEqual(
        expect.arrayContaining([member(id, `pam-${kind}@ours.test`)]),
      );
      for (const app of apps(`pam-${kind}@ours.test`)) {
        expect(writer.written).not.toContainEqual(app);
      }
    },
  );

  it("takes those Apps with their last Payroll team, though they're in one of another Team kind", async () => {
    const payroll = await teamOf("pam8@ours.test");
    await teamOfKind("finance", "pam8@ours.test");

    await data.removeOperationsTeamMember(payroll, "pam8@ours.test");

    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        member(payroll, "pam8@ours.test"),
        ...apps("pam8@ours.test"),
      ]),
    );
  });

  it("keeps those Apps while they're in any Payroll team, Archived ones included, and takes them with their last", async () => {
    const first = await teamOf("pam2@ours.test");
    const second = await teamOf("pam2@ours.test");
    await data.archiveOperationsTeam(second);

    await data.removeOperationsTeamMember(first, "pam2@ours.test");

    expect(writer.deleted).toEqual([member(first, "pam2@ours.test")]);
    writer.clear();

    await data.removeOperationsTeamMember(second, "pam2@ours.test");

    expect(writer.deleted).toHaveLength(4);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        member(second, "pam2@ours.test"),
        ...apps("pam2@ours.test"),
      ]),
    );
  });

  it("clears the cached lists of whoever joins or leaves", async () => {
    const id = await teamOf();
    const cache = listCache(db);
    const key = {
      email: "pam9@ours.test",
      relation: "can_manage_legal_entities",
      type: "operations_team",
    };

    for (const change of [
      () => data.addOperationsTeamMember(id, key.email),
      () => data.removeOperationsTeamMember(id, key.email),
    ]) {
      const fetchedAt = new Date();
      await cache.put(key, { ids: [], fetchedAt });
      expect((await cache.get(key))?.fetchedAt).toEqual(fetchedAt);
      await change();
      expect((await cache.get(key))?.fetchedAt).not.toEqual(fetchedAt);
    }
  });

  it("gives a current member every one of those Apps when the README's reconcile runs", async () => {
    const id = await teamOf("pam10@ours.test");
    await data.archiveOperationsTeam(id);
    writer.clear();

    // As "Reconciling by hand" enqueues each team.
    await sql`
      insert into tuple_outbox (record_id, after)
      values (${id}, '{"type": "operations_team", "members": []}')
    `.execute(db);
    await drainTupleOutbox(db, writer, entitiesTuples);

    expect(writer.written).toEqual(
      expect.arrayContaining(apps("pam10@ours.test")),
    );
  });

  it("takes nothing away when a team is Archived", async () => {
    const id = await teamOf("pam@ours.test");

    await data.archiveOperationsTeam(id);

    expect(writer.deleted).toEqual([]);
  });

  it("writes the tuples before it announces the Change", async () => {
    const id = await teamOf();
    const written: unknown[][] = [];
    const publish = publisher.publish.bind(publisher);
    publisher.publish = (events) => {
      written.push([...writer.written]);
      return publish(events);
    };

    await data.addOperationsTeamMember(id, "pam@ours.test");

    expect(written).toHaveLength(1);
    expect(written[0]).toContainEqual(member(id, "pam@ours.test"));
  });

  it("still saves when FGA doesn't answer, and a later drain writes the team as it is by then", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await teamOf();
    writer.failing = true;
    await data.addOperationsTeamMember(id, "pam3@ours.test");
    await data.addOperationsTeamMember(id, "zoe3@ours.test");
    await data.removeOperationsTeamMember(id, "pam3@ours.test");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
    expect(await membersOf(id)).toEqual(emails("zoe3@ours.test"));

    writer.failing = false;
    await drainTupleOutbox(db, writer, entitiesTuples);

    expect(writer.written).toContainEqual(member(id, "zoe3@ours.test"));
    expect(writer.written).not.toContainEqual(member(id, "pam3@ours.test"));
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        member(id, "pam3@ours.test"),
        ...apps("pam3@ours.test"),
      ]),
    );
    expect(await db.selectFrom("tupleOutbox").select("id").execute()).toEqual(
      [],
    );
  });
});

describe("Operations team Events", () => {
  it("carry the members after, and those before when they changed", async () => {
    const id = await teamOf("pam@ours.test");

    await data.addOperationsTeamMember(id, "zoe@ours.test");
    await data.editOperationsTeam(id, {
      name: `Team ${newId()}`,
      country: "GB",
      region: null,
    });

    const both = emails("pam@ours.test", "zoe@ours.test");
    expect(publisher.published).toMatchObject([
      {
        detailType: "Operations team changed",
        detail: {
          by: alice,
          operationsTeam: { id, members: both, version: 3 },
          before: { members: emails("pam@ours.test") },
        },
      },
      {
        detailType: "Operations team changed",
        detail: { operationsTeam: { id, members: both, version: 4 } },
      },
    ]);
    expect(publisher.published[1]!.detail).not.toHaveProperty("before.members");
  });
});

describe("Email changed", () => {
  it("moves each membership to a new email at one of our own domains, as a Change by System", async () => {
    const first = await teamOf("pam4@ours.test", "zoe@ours.test");
    const second = await teamOf("pam4@ours.test");
    const other = await teamOf("zoe@ours.test");

    await changeEmail("pam4@ours.test", "pamela@ours.example");

    expect(await membersOf(first)).toEqual(
      emails("pamela@ours.example", "zoe@ours.test"),
    );
    expect(await membersOf(second)).toEqual(emails("pamela@ours.example"));
    expect((await changesOf(second))[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      reason: "Email change",
      before: { members: emails("pam4@ours.test") },
      after: { members: emails("pamela@ours.example") },
    });
    expect(await changesOf(other)).toHaveLength(2);
    expect(publisher.published).toMatchObject([
      { detail: { by: SYSTEM, operationsTeam: { id: first } } },
      { detail: { by: SYSTEM, operationsTeam: { id: second } } },
    ]);
    expect(writer.written).toEqual(
      expect.arrayContaining([
        member(first, "pamela@ours.example"),
        member(second, "pamela@ours.example"),
        ...apps("pamela@ours.example"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        member(first, "pam4@ours.test"),
        member(second, "pam4@ours.test"),
        ...apps("pam4@ours.test"),
      ]),
    );
  });

  it("ends the membership when the new email is at any other domain, an Archived team's too", async () => {
    const id = await teamOf("pam5@ours.test");
    await data.archiveOperationsTeam(id);
    writer.clear();

    await changeEmail("pam5@ours.test", "pam@elsewhere.test");

    expect(await membersOf(id)).toEqual([]);
    expect((await changesOf(id))[0]).toMatchObject({
      by: SYSTEM,
      reason: "Email change",
      before: { members: emails("pam5@ours.test") },
      after: { members: [] },
    });
    expect(writer.written).toEqual([platform(id)]);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        member(id, "pam5@ours.test"),
        ...apps("pam5@ours.test"),
      ]),
    );
  });

  it("leaves one membership where the new email was a member already, and changes nothing when it's heard again", async () => {
    const id = await teamOf("pam6@ours.test", "pamela6@ours.test");

    await changeEmail("pam6@ours.test", "pamela6@ours.test");
    await changeEmail("pam6@ours.test", "pamela6@ours.test");

    expect(await membersOf(id)).toEqual(emails("pamela6@ours.test"));
    expect(await changesOf(id)).toHaveLength(4);
  });

  it("fails, so it's tried again, rather than end every membership when the stage names no domain of ours", async () => {
    const id = await teamOf("pam7@ours.test");

    await expect(
      receive(
        db,
        {
          source: "poc.settings",
          detailType: "Email changed",
          detail: {
            id: newId(),
            userId: "auth0|pam",
            from: "pam7@ours.test",
            to: "pamela7@ours.test",
            at: changedAt,
          },
        },
        { publisher, writer, ownDomains: [] },
      ),
    ).rejects.toThrow("OWN_EMAIL_DOMAINS");

    expect(await membersOf(id)).toEqual(emails("pam7@ours.test"));
  });
});
