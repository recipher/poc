// @vitest-environment node
import {
  type Author,
  bulkGenerationEndedDetailType,
  type EntitiesEvent,
  entitiesSource,
  operationsTeamAnnouncedDetailType,
  operationsTeamDetailTypes,
  overseasBasisReviewDueDetailType,
  payrollProviderAnnouncedDetailType,
  payrollProviderDetailTypes,
  payrollProviderMembershipsEndingDetailType,
} from "@poc/events";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { describe, expect, it } from "vitest";

import { entitiesNotifications } from "./entities.ts";

const eventId = "01KH0000000000000000000EE1";
const teamId = "01KH00000000000000000000T1";
const providerId = "01KH00000000000000000000P1";

const alice: Author = {
  id: "auth0|alice",
  name: "Alice Admin",
  email: "Alice@Example.com",
};
const system: Author = { id: "system", name: "System", email: "" };

/** A fake FGA's ListUsers: Alice, Bob and Priya are Administrators. */
function fga() {
  const asked: string[] = [];
  const users: UserLister = {
    async usersOf(object, relation) {
      asked.push(`${relation} ${object}`);
      return relation === "administrator" && object === "platform:poc"
        ? ["alice@example.com", "bob@example.com", "priya@example.com"]
        : [];
    },
  };
  return { users, asked };
}

const emails = (...names: string[]) =>
  names.map((name) => ({ email: `${name}@example.com` }));

const audited = {
  archived: false,
  version: 2,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: alice,
};

/** An Event about UK Operations, left with `members`. */
const team = (
  members: unknown,
  before?: Record<string, unknown>,
  {
    by = alice,
    detailType = operationsTeamDetailTypes.changed as string,
    name = "UK Operations",
    kind = undefined as string | undefined,
  } = {},
) =>
  ({
    source: entitiesSource,
    detailType,
    detail: {
      id: eventId,
      by,
      operationsTeam: {
        id: teamId,
        name,
        kind,
        country: "GB",
        region: null,
        members,
        ...audited,
      },
      before,
    },
  }) as unknown as EntitiesEvent;

/** An Event about Liffey Payroll, left with `members`. */
const provider = (
  members: unknown,
  before?: Record<string, unknown>,
  {
    by = alice,
    detailType = payrollProviderDetailTypes.changed as string,
  } = {},
) =>
  ({
    source: entitiesSource,
    detailType,
    detail: {
      id: eventId,
      by,
      payrollProvider: {
        id: providerId,
        name: "Liffey Payroll",
        kind: "external",
        country: "IE",
        region: null,
        members,
        ...audited,
      },
      before,
    },
  }) as unknown as EntitiesEvent;

const until = (endsOn: string, ...names: string[]) =>
  emails(...names).map((member) => ({ ...member, endsOn }));

const ending = (...members: { email: string; endsOn: string }[]) =>
  ({
    source: entitiesSource,
    detailType: payrollProviderMembershipsEndingDetailType,
    detail: {
      id: eventId,
      by: system,
      payrollProviderId: providerId,
      payrollProviderName: "Liffey Payroll",
      members,
    },
  }) as EntitiesEvent;

const reviewDue: EntitiesEvent = {
  source: entitiesSource,
  detailType: overseasBasisReviewDueDetailType,
  detail: {
    id: eventId,
    by: system,
    payrollProviderId: providerId,
    payrollProviderName: "Liffey Payroll",
    overseasBasis: { country: "IE", reviewDate: "2027-03-04" },
  },
};

describe("someone given access", () => {
  it("tells whoever an Administrator added to an Operations team, and nobody else, by the workflow nobody can turn off, opening Files", async () => {
    const { users, asked } = fga();

    expect(
      await entitiesNotifications(
        team(emails("priya", "tom"), { members: emails("priya") }),
        users,
      ),
    ).toEqual([
      {
        workflow: "access-given",
        to: "tom@example.com",
        subject: "You now have access to UK Operations’ files",
        body: "Alice Admin added you to UK Operations. In Files, you can now see what it sends and receives, and send and ask for files yourself.",
        // They may not see Entities.
        data: { app: "files", path: "/" },
      },
    ]);
    expect(asked).toEqual([]);
  });

  it.each([
    {
      kind: "payroll",
      name: "UK Operations",
      subject: "You now have access to UK Operations’ files",
      body: "Alice Admin added you to UK Operations. In Files, you can now see what it sends and receives, and send and ask for files yourself.",
      data: { app: "files", path: "/" },
    },
    {
      kind: "hr",
      name: "UK People",
      subject: "You now have access to the Workers UK People covers",
      body: "Alice Admin added you to UK People. In Worker, you can now see and change every Worker it covers, and in Time, decide their Leave.",
      data: { app: "worker", path: "/" },
    },
    {
      kind: "account",
      name: "UK Clients",
      subject: "You now have access to the Accounts UK Clients covers",
      body: "Alice Admin added you to UK Clients. In Account, you can now see and change every Account it covers, and manage its Account members.",
      data: { app: "account", path: "/" },
    },
  ])(
    "words it for a team of kind $kind, opening the App it gives",
    async ({ kind, name, ...expected }) => {
      expect(
        await entitiesNotifications(
          team(emails("tom"), { members: [] }, { kind, name }),
          fga().users,
        ),
      ).toEqual([
        { workflow: "access-given", to: "tom@example.com", ...expected },
      ]);
    },
  );

  it("tells whoever is added to a Payroll provider, opening their one page in Files", async () => {
    expect(
      await entitiesNotifications(
        provider(until("2027-06-28", "greta", "nia"), {
          members: until("2027-06-28", "greta"),
        }),
        fga().users,
      ),
    ).toEqual([
      {
        workflow: "access-given",
        to: "nia@example.com",
        subject: "You now have access for Liffey Payroll",
        body: "Alice Admin added you to Liffey Payroll. You can now exchange its files with us in Files, and see the Pay groups it runs and their Legal Entities.",
        data: { app: "files", path: "/your-files" },
      },
    ]);
  });
});

describe("an Administrator who adds themselves to an Operations team", () => {
  it("tells its other members, in Files, and the other Administrators, on its Members tab, each once", async () => {
    const told = await entitiesNotifications(
      team(emails("alice", "priya", "tom"), {
        members: emails("priya", "tom"),
      }),
      fga().users,
    );

    const members = `/teams/${teamId}/members`;
    expect(told.map(({ to, data }) => [to, data])).toEqual([
      ["bob@example.com", { app: "entities", path: members }],
      ["priya@example.com", { app: "entities", path: members }],
      ["tom@example.com", { app: "files", path: "/" }],
    ]);
    for (const { workflow, subject, body } of told) {
      expect(workflow).toBe("entities-changed");
      expect(subject).toBe("Alice Admin joined UK Operations");
      expect(body).toBe(
        "Alice Admin added themselves to UK Operations, so they can now open its files.",
      );
    }
  });

  it.each([
    {
      kind: "payroll",
      name: "UK Operations",
      body: "Alice Admin added themselves to UK Operations, so they can now open its files.",
      app: "files",
    },
    {
      kind: "hr",
      name: "UK People",
      body: "Alice Admin added themselves to UK People, so they now look after the Workers it covers.",
      app: "worker",
    },
    {
      kind: "account",
      name: "UK Clients",
      body: "Alice Admin added themselves to UK Clients, so they now look after the Accounts it covers.",
      app: "account",
    },
  ])(
    "words it for a team of kind $kind, opening the App it gives for a member who isn't an Administrator",
    async ({ kind, name, body, app }) => {
      const told = await entitiesNotifications(
        team(
          emails("alice", "tom"),
          { members: emails("tom") },
          { kind, name },
        ),
        fga().users,
      );

      expect(told.map(({ to, data }) => [to, data.app])).toEqual([
        ["bob@example.com", "entities"],
        ["priya@example.com", "entities"],
        ["tom@example.com", app],
      ]);
      for (const { subject, body: said } of told) {
        expect(subject).toBe(`Alice Admin joined ${name}`);
        expect(said).toBe(body);
      }
    },
  );

  it("tells nobody of adding themselves to a Payroll provider of ours", async () => {
    expect(
      await entitiesNotifications(
        provider(until("2027-06-28", "alice", "greta"), {
          members: until("2027-06-28", "greta"),
        }),
        fga().users,
      ),
    ).toEqual([]);
  });

  it("fails while FGA is silent, so it's retried", async () => {
    const silent: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("silent")),
    };

    await expect(
      entitiesNotifications(team(emails("alice"), { members: [] }), silent),
    ).rejects.toThrow(FgaUnavailable);
  });
});

describe("a change that gives nobody access", () => {
  const gained = (kind: string) =>
    team(
      emails("alice", "priya", "tom"),
      { members: emails("priya") },
      { kind },
    );

  it.each([
    [
      "someone, and the Administrator themselves, added to a Finance team",
      gained("finance"),
    ],
    ["the same of an Onboarding team", gained("onboarding")],
    ["the same of a team of a kind it doesn't know", gained("legal")],
    [
      "a membership ended",
      team(emails("priya"), { members: emails("priya", "tom") }),
    ],
    [
      "memberships ended by the daily job",
      provider([], { members: until("2027-06-28", "nia") }, { by: system }),
    ],
    [
      "memberships renewed",
      provider(until("2027-12-28", "nia"), {
        members: until("2027-06-28", "nia"),
      }),
    ],
    [
      "a member moved to their new email by an Email change",
      team(
        emails("tom.new"),
        { members: emails("tom") },
        {
          by: system,
        },
      ),
    ],
    ["a new name", team(emails("tom"), { name: "Operations" })],
    ["no before", team(emails("tom"))],
    [
      "an Event from a deploy that sent no members",
      team(undefined, { members: [] }),
    ],
    [
      "a before.members of a shape it doesn't know",
      team(emails("tom"), { members: "tom" }),
    ],
    [
      "a team announced again",
      team(emails("tom"), undefined, {
        detailType: operationsTeamAnnouncedDetailType,
      }),
    ],
    [
      "a Payroll provider announced again, whatever it carries",
      provider(
        until("2027-06-28", "nia"),
        { members: [] },
        { detailType: payrollProviderAnnouncedDetailType },
      ),
    ],
    [
      "a restored Payroll provider",
      provider(
        until("2027-06-28", "nia"),
        { archived: true },
        { detailType: payrollProviderDetailTypes.restored },
      ),
    ],
    [
      "an Event it doesn't know",
      team(
        emails("tom"),
        { members: [] },
        {
          detailType: "Operations team merged",
        },
      ),
    ],
  ])("tells nobody of %s, asking FGA nothing", async (_, event) => {
    const { users, asked } = fga();

    expect(await entitiesNotifications(event, users)).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("a reminder to Administrators", () => {
  it("says how many memberships end and when, in one Notification each, opening the provider's Members tab", async () => {
    const told = await entitiesNotifications(
      ending(...until("2027-07-12", "greta", "nia")),
      fga().users,
    );

    expect(told.map(({ to }) => to)).toEqual([
      "alice@example.com",
      "bob@example.com",
      "priya@example.com",
    ]);
    expect(told[0]).toEqual({
      workflow: "entities-changed",
      to: "alice@example.com",
      subject: "Liffey Payroll’s memberships are ending",
      body: "2 memberships of Liffey Payroll end on 12 July 2027. Renew them before then, or those members lose their access.",
      data: { app: "entities", path: `/providers/${providerId}/members` },
    });
  });

  it.each([
    [
      "one",
      ending(...until("2027-07-12", "nia")),
      "1 membership of Liffey Payroll ends on 12 July 2027. Renew it before then, or that member loses their access.",
    ],
    [
      "several on different days, whatever their order",
      ending(
        ...until("2027-07-14", "greta"),
        ...until("2027-07-12", "nia"),
        ...until("2027-07-13", "sam"),
      ),
      "3 memberships of Liffey Payroll end between 12 July 2027 and 14 July 2027. Renew them before then, or those members lose their access.",
    ],
  ])("words %s", async (_, event, body) => {
    const [told] = await entitiesNotifications(event, fga().users);

    expect(told!.body).toBe(body);
  });

  it("words an Overseas basis by its review date, opening its tab", async () => {
    const told = await entitiesNotifications(reviewDue, fga().users);

    expect(told).toHaveLength(3);
    expect(told[0]).toEqual({
      workflow: "entities-changed",
      to: "alice@example.com",
      subject: "Liffey Payroll’s Overseas basis is due for review",
      body: "Liffey Payroll’s Overseas basis is in force until the end of 4 March 2027. After that we can’t send it files, and it can’t download those we sent, until an Administrator records it again.",
      data: {
        app: "entities",
        path: `/providers/${providerId}/overseas-basis`,
      },
    });
  });
});

describe("a Bulk generation that ended", () => {
  const bulkGenerationId = "01KH00000000000000000000B1";

  /** One Alice started, which finished all 12 of its Cycles unless said otherwise. */
  const ended = ({
    by = alice,
    outcome = "finished" as "finished" | "stopped",
    total = 12,
    done = 12,
    problems = 0,
  } = {}): EntitiesEvent => ({
    source: entitiesSource,
    detailType: bulkGenerationEndedDetailType,
    detail: {
      id: eventId,
      by,
      bulkGenerationId,
      outcome,
      cycles: { total, done, problems },
    },
  });

  it("tells only the Administrator who started it, by their email as a key, opening its page", async () => {
    const { users, asked } = fga();

    expect(await entitiesNotifications(ended({ problems: 2 }), users)).toEqual([
      {
        workflow: "entities-changed",
        to: "alice@example.com",
        subject: "Bulk generation finished",
        body: "12 Cycles done: 2 had problems.",
        data: {
          app: "entities",
          path: `/schedules/bulk-generations/${bulkGenerationId}`,
        },
      },
    ]);
    expect(asked).toEqual([]);
  });

  it.each([
    [
      "finished with no problems",
      ended(),
      "Bulk generation finished",
      "12 Cycles done: none had problems.",
    ],
    [
      "finished, of one Cycle",
      ended({ total: 1, done: 1, problems: 1 }),
      "Bulk generation finished",
      "1 Cycle done: 1 had problems.",
    ],
    [
      "stopped",
      ended({ outcome: "stopped", done: 5, problems: 2 }),
      "Bulk generation stopped",
      "It stopped after 5 of 12 Cycles: 2 had problems. Open it to generate the rest.",
    ],
    [
      "stopped before its first Cycle",
      ended({ outcome: "stopped", done: 0 }),
      "Bulk generation stopped",
      "It stopped after 0 of 12 Cycles: none had problems. Open it to generate the rest.",
    ],
  ])("words one that %s", async (_, event, subject, body) => {
    const [told] = await entitiesNotifications(event, fga().users);

    expect(told).toMatchObject({ subject, body });
  });

  it("tells nobody of one System started", async () => {
    expect(
      await entitiesNotifications(ended({ by: system }), fga().users),
    ).toEqual([]);
  });
});
