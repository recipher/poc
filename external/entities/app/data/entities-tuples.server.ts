// What Entities' tuple outbox drains to FGA (ADRs 0034, 0109, 0110): each
// Operations team's and Payroll provider's `platform` and members, and the
// membership of Apps being one gives, kept while they're a member of any:
// `operations_member` on `app:files`, for a Payroll team's alone, and
// `payroll_provider_member` on `app:files` and `app:entities`. An HR or
// Account team is linked to what it covers, and its members get the Apps they
// see it in (ADR 0123). An Archived Payroll team's members keep theirs, and
// any other Archived team's or provider's don't. One outbox and this source
// serve both: a state says which kind it is.
import { knownUserObject, type Place, teamCoverage } from "@poc/fga";
import { listCache, type AppGrant, type TupleSource } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { TeamKind } from "../lib/operations-teams.ts";

/** The kinds of record Entities keeps members of, by their type in FGA. */
export type MemberedType = "operations_team" | "payroll_provider";

/**
 * The part of a record its tuples are made from, as the triggers put it in
 * the tuple outbox (`2026122800_create_operations_team_members`,
 * `2026122801_create_payroll_provider_members`,
 * `2026122903_enqueue_operations_team_coverage`): its type in FGA, and the
 * emails of members. A row from a change to one member names that email
 * alone, whether they joined or left, and one from archiving or restoring a
 * Payroll provider all of its members; a read names every member with
 * access now, so none of an Archived Payroll provider's.
 *
 * An Operations team's has its Team kind too, but for a new team's row and
 * those from before the triggers gave it, and its Country, Region and whether
 * it's Archived, when it's read or when a row is of a change to them.
 */
export interface MemberedState extends Place {
  type: MemberedType;
  members: string[];
  kind?: TeamKind;
  archived?: boolean;
}

/**
 * How an HR or Account team covers records (ADR 0123): its relation on the
 * Country's or Region's `coverage`, and what its members are on which Apps.
 */
const covering = {
  hr: {
    link: "hr_team",
    member: "hr_team_member",
    apps: ["app:worker"],
  },
  account: {
    link: "account_team",
    member: "account_team_member",
    apps: ["app:account", "app:entities"],
  },
} as const;

const covers = (kind: TeamKind | undefined): kind is keyof typeof covering =>
  kind !== undefined && kind in covering;

/** Each kind's records in `ids` there are, by id, with who has access. */
const readers = {
  async operations_team(db, ids) {
    const teams = await db
      .selectFrom("operationsTeams")
      .select(["id", "kind", "country", "region", "archived"])
      .where("id", "in", ids)
      .execute();
    const members = await db
      .selectFrom("operationsTeamMembers")
      .select(["operationsTeamId as id", "email"])
      .where("operationsTeamId", "in", ids)
      .where("removed", "=", false)
      .orderBy("email")
      .execute();
    return { records: teams, members };
  },
  async payroll_provider(db, ids) {
    const providers = await db
      .selectFrom("payrollProviders")
      .select("id")
      .where("id", "in", ids)
      .execute();
    const members = await providerMembersWithAccess(db)
      .select(["payrollProviderMembers.payrollProviderId as id", "email"])
      .where("payrollProviderId", "in", ids)
      .orderBy("email")
      .execute();
    return { records: providers, members };
  },
} satisfies Record<
  MemberedType,
  (
    db: Kysely<DB>,
    ids: string[],
  ) => Promise<{
    records: ({ id: string } & Omit<MemberedState, "type" | "members">)[];
    members: { id: string; email: string }[];
  }>
>;

/** The memberships that give access: an Archived provider's give none. */
const providerMembersWithAccess = (db: Kysely<DB>) =>
  db
    .selectFrom("payrollProviderMembers")
    .innerJoin(
      "payrollProviders",
      "payrollProviders.id",
      "payrollProviderMembers.payrollProviderId",
    )
    .where("removed", "=", false)
    .where("archived", "=", false);

/** The members of a state of `type`, or none for the other kind's. */
const membersOfA =
  (type: MemberedType) =>
  (state: MemberedState): string[] =>
    state.type === type ? state.members : [];

/** What a member of any Payroll provider, not Archived, is on `object`. */
const payrollProviderMemberOf = (
  object: string,
): AppGrant<DB, MemberedState> => ({
  object,
  relation: "payroll_provider_member",
  emails: membersOfA("payroll_provider"),
  async holding(db, emails) {
    const rows = await providerMembersWithAccess(db)
      .select("email")
      .distinct()
      .where("email", "in", emails)
      .execute();
    return rows.map(({ email }) => email);
  },
});

/** The members of any Operations team of `kind`, Archived ones included. */
const teamMembers = (db: Kysely<DB>, kind: TeamKind, emails: string[]) =>
  db
    .selectFrom("operationsTeamMembers")
    .innerJoin(
      "operationsTeams",
      "operationsTeams.id",
      "operationsTeamMembers.operationsTeamId",
    )
    .select("email")
    .distinct()
    .where("email", "in", emails)
    .where("removed", "=", false)
    .where("kind", "=", kind);

/** What a member of any team of `kind`, not Archived, is on its Apps. */
const coveringMembersOf = (
  kind: keyof typeof covering,
): AppGrant<DB, MemberedState>[] =>
  covering[kind].apps.map((object) => ({
    object,
    relation: covering[kind].member,
    // A state that doesn't say its kind may be of this one.
    emails: (state) =>
      state.kind === undefined || state.kind === kind
        ? membersOfA("operations_team")(state)
        : [],
    async holding(db, emails) {
      const rows = await teamMembers(db, kind, emails)
        .where("archived", "=", false)
        .execute();
      return rows.map(({ email }) => email);
    },
  }));

/** Entities' tuple source, for its drains, sweep, daily job and migrator. */
export const entitiesTuples: TupleSource<DB, MemberedState> = {
  // Names the locks its drains take, not a type in FGA: `object` does that.
  type: "entities",
  object: (id, { type }) => `${type}:${id}`,

  async read(db, ids) {
    const states = new Map<string, MemberedState>();
    for (const type of ["operations_team", "payroll_provider"] as const) {
      const { records, members } = await readers[type](db, ids);
      for (const { id, ...record } of records) {
        states.set(id, {
          type,
          ...record,
          members: members
            .filter((member) => member.id === id)
            .map(({ email }) => email),
        });
      }
    }
    return states;
  },

  related: (id, { type, members, kind, archived, ...place }) => [
    ...members.flatMap((email) => {
      const user = knownUserObject(email);
      return user
        ? [{ user, relation: "member", object: `${type}:${id}` }]
        : [];
    }),
    ...(covers(kind) && !archived
      ? teamCoverage(`${type}:${id}`, covering[kind].link, place)
      : []),
  ],

  grants: [
    {
      object: "app:files",
      relation: "operations_member",
      emails: membersOfA("operations_team"),
      // A member of any Payroll team, the one Team kind whose members
      // exchange files (ADR 0123), Archived ones included.
      async holding(db, emails) {
        const rows = await teamMembers(db, "payroll", emails).execute();
        return rows.map(({ email }) => email);
      },
    },
    ...coveringMembersOf("hr"),
    ...coveringMembersOf("account"),
    payrollProviderMemberOf("app:files"),
    payrollProviderMemberOf("app:entities"),
  ],

  async ids(db) {
    const rows = await db
      .selectFrom("operationsTeams")
      .select("id")
      .unionAll(db.selectFrom("payrollProviders").select("id"))
      .orderBy("id")
      .execute();
    return rows.map(({ id }) => id);
  },

  // Which Payroll providers' Legal Entities a User's lists show goes by
  // their memberships, which only these changes move.
  clearLists: (db, emails) => listCache(db).clear(emails),
};
