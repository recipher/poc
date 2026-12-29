// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox, reconcileTuples } from "@poc/fga/server";
import { fakeTupleStore, fakeWriter } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TeamKind } from "../lib/operations-teams.ts";
import { entitiesTuples } from "./entities-tuples.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { receive } from "./receive.server.ts";

// The cases add Operations teams and members, so they get their own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@ours.test" };
const ownDomains = ["ours.test"];
const publisher = memoryPublisher<EntitiesEvent>();

/** FGA, as the writes of each case leave it: nothing in it at first. */
let store = fakeTupleStore();
let data = createEntitiesData(db, alice, publisher, {
  writer: store,
  ownDomains,
});

beforeEach(async () => {
  // Whatever the seed or an earlier case left queued goes nowhere.
  await drainTupleOutbox(db, fakeWriter(), entitiesTuples);
  store = fakeTupleStore();
  data = createEntitiesData(db, alice, publisher, {
    writer: store,
    ownDomains,
  });
});

/** Adds an Operations team of `kind` with `members`, giving its id. */
async function teamOf(
  kind: TeamKind,
  place: { country: Country; region: string | null },
  ...members: string[]
) {
  const added = await data.addOperationsTeam({
    name: `Team ${newId()}`,
    kind,
    ...place,
  });
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  for (const email of members) {
    const result = await data.addOperationsTeamMember(id, email);
    if (!result.ok) throw new Error(result.failure);
  }
  return id;
}

const moveTo = (
  id: string,
  place: { country: Country; region: string | null },
) => data.editOperationsTeam(id, { name: `Team ${newId()}`, ...place });

const britain = { country: "GB", region: null } as const;
const scotland = { country: "GB", region: "GB-SCT" } as const;
const ireland = { country: "IE", region: null } as const;

/** What the team is linked to, each as `coverage:GB#hr_team`. */
const linksOf = (id: string) =>
  store.tuples
    .filter(({ user }) => user === `operations_team:${id}`)
    .map(({ object, relation }) => `${object}#${relation}`);

/** What `email` is of the Apps, each as `app:worker#hr_team_member`. */
const appsOf = (email: string) =>
  store.tuples
    .filter(
      ({ user, object }) =>
        user === `user:${email}` && object.startsWith("app:"),
    )
    .map(({ object, relation }) => `${object}#${relation}`)
    .sort();

const hrApps = ["app:worker#hr_team_member"];
const accountApps = [
  "app:account#account_team_member",
  "app:entities#account_team_member",
];

describe("what an HR or Account team is linked to", () => {
  it.each([
    ["hr", britain, "coverage:GB#hr_team"],
    ["hr", scotland, "coverage:GB-SCT#hr_team"],
    ["account", britain, "coverage:GB#account_team"],
    ["account", scotland, "coverage:GB-SCT#account_team"],
  ] as const)(
    "links a team of the Team kind %s in %o to %s alone",
    async (kind, place, link) => {
      expect(linksOf(await teamOf(kind, place))).toEqual([link]);
    },
  );

  it.each(["payroll", "finance", "onboarding"] as const)(
    "links a team of the Team kind %s to nothing, wherever it moves",
    async (kind) => {
      const id = await teamOf(kind, scotland);
      await moveTo(id, ireland);

      expect(linksOf(id)).toEqual([]);
    },
  );

  it("moves the link with the team's Region and Country", async () => {
    const id = await teamOf("hr", britain);

    await moveTo(id, scotland);
    expect(linksOf(id)).toEqual(["coverage:GB-SCT#hr_team"]);
    await moveTo(id, ireland);
    expect(linksOf(id)).toEqual(["coverage:IE#hr_team"]);
  });

  it("deletes the link while the team is Archived, and brings it back once it's restored", async () => {
    const id = await teamOf("account", scotland);

    await data.archiveOperationsTeam(id);
    expect(linksOf(id)).toEqual([]);
    await data.restoreOperationsTeam(id);
    expect(linksOf(id)).toEqual(["coverage:GB-SCT#account_team"]);
  });

  it("leaves no old link behind when the moves were made while FGA didn't answer", async () => {
    const id = await teamOf("hr", britain);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createEntitiesData(db, alice, publisher, {
      writer: fakeWriter({ failing: true }),
      ownDomains,
    });
    for (const place of [scotland, ireland]) {
      await failing.editOperationsTeam(id, {
        name: `Team ${newId()}`,
        ...place,
      });
    }
    error.mockRestore();

    await drainTupleOutbox(db, store, entitiesTuples);

    expect(linksOf(id)).toEqual(["coverage:IE#hr_team"]);
  });
});

describe("the Apps an HR or Account team's members get", () => {
  it.each([
    ["hr", hrApps],
    ["account", accountApps],
    ["finance", []],
    ["onboarding", []],
    ["payroll", ["app:files#operations_member"]],
  ] as const)(
    "makes a member of a team of the Team kind %s %j, until they're removed",
    async (kind, apps) => {
      const email = `pam-${kind}@ours.test`;
      const id = await teamOf(kind, britain, email);
      expect(appsOf(email)).toEqual(apps);

      await data.removeOperationsTeamMember(id, email);

      expect(appsOf(email)).toEqual([]);
    },
  );

  it("keeps them while they're in any open team of the kind, and no other kind's", async () => {
    const email = "quin@ours.test";
    const first = await teamOf("hr", britain, email);
    const second = await teamOf("hr", ireland, email);
    await teamOf("account", ireland, email);

    await data.removeOperationsTeamMember(first, email);
    expect(appsOf(email)).toEqual([...accountApps, ...hrApps]);
    await data.removeOperationsTeamMember(second, email);
    expect(appsOf(email)).toEqual(accountApps);
  });

  it("takes them from a team's members when it's Archived, unless they're in another open one, and gives them back once it's restored", async () => {
    const [ros, sam] = ["ros@ours.test", "sam@ours.test"];
    const id = await teamOf("hr", britain, ros, sam);
    await teamOf("hr", ireland, sam);

    await data.archiveOperationsTeam(id);
    expect(appsOf(ros)).toEqual([]);
    expect(appsOf(sam)).toEqual(hrApps);
    await data.restoreOperationsTeam(id);
    expect(appsOf(ros)).toEqual(hrApps);
  });

  it.each([
    ["at one of our own domains moves them", "tessa@ours.test", hrApps],
    ["at any other ends them", "tess@elsewhere.test", []],
  ] as const)("an Email change %s", async (_, to, apps) => {
    const from = "tess@ours.test";
    const id = await teamOf("hr", britain, from);

    await receive(
      db,
      {
        source: "poc.settings",
        detailType: "Email changed",
        detail: {
          id: newId(),
          userId: "auth0|tess",
          from,
          to,
          at: "2026-12-28T10:00:00Z",
        },
      },
      { publisher, writer: store, ownDomains },
    );

    expect(appsOf(from)).toEqual([]);
    expect(appsOf(to)).toEqual(apps);
    expect(linksOf(id)).toEqual(["coverage:GB#hr_team"]);
  });
});

describe("reconcileTuples, for HR and Account teams", () => {
  it("writes every open one's link and its members' Apps again, and takes the Apps from anyone in none", async () => {
    const hr = await teamOf("hr", scotland, "uma@ours.test");
    const account = await teamOf("account", ireland, "vic@ours.test");
    const archived = await teamOf("hr", britain, "wes@ours.test");
    await data.archiveOperationsTeam(archived);
    // FGA as drift might leave it: only what shouldn't be there.
    store = fakeTupleStore([
      ...["app:account", "app:entities"].map((object) => ({
        user: "user:nobody@ours.test",
        relation: "account_team_member",
        object,
      })),
      ...["nobody@ours.test", "wes@ours.test"].map((email) => ({
        user: `user:${email}`,
        relation: "hr_team_member",
        object: "app:worker",
      })),
    ]);

    await reconcileTuples(db, store, entitiesTuples);

    expect(linksOf(hr)).toEqual(["coverage:GB-SCT#hr_team"]);
    expect(linksOf(account)).toEqual(["coverage:IE#account_team"]);
    expect(linksOf(archived)).toEqual([]);
    expect(appsOf("uma@ours.test")).toEqual(hrApps);
    expect(appsOf("vic@ours.test")).toEqual(accountApps);
    for (const email of ["wes@ours.test", "nobody@ours.test"]) {
      expect(appsOf(email)).toEqual([]);
    }
  });
});
