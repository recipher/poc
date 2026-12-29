// What Entities' tuple outbox drains to FGA (ADRs 0034, 0109, 0110): each
// Operations team's and Payroll provider's `platform` and members, and the
// membership of Apps being one gives, kept while they're a member of any:
// `operations_member` on `app:files`, for a Payroll team's alone (ADR 0123),
// and `payroll_provider_member` on `app:files` and `app:entities`. An
// Archived team's members keep theirs, and an Archived provider's don't. One
// outbox and this source serve both: a state says which kind it is.
import { knownUserObject } from "@poc/fga";
import { listCache, type AppGrant, type TupleSource } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** The kinds of record Entities keeps members of, by their type in FGA. */
export type MemberedType = "operations_team" | "payroll_provider";

/**
 * The part of a record its tuples are made from, as the triggers put it in
 * the tuple outbox (`2026122800_create_operations_team_members`,
 * `2026122801_create_payroll_provider_members`): its type in FGA, and the
 * emails of members. A row from a change to one member names that email
 * alone, whether they joined or left, and one from archiving or restoring a
 * Payroll provider all of its members; a read names every member with
 * access now, so none of an Archived Payroll provider's.
 */
export interface MemberedState {
  type: MemberedType;
  members: string[];
}

/** Each kind's records in `ids` there are, by id, with who has access. */
const readers = {
  async operations_team(db, ids) {
    const teams = await db
      .selectFrom("operationsTeams")
      .select("id")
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
    records: { id: string }[];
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

/** Entities' tuple source, for its drains, sweep, daily job and migrator. */
export const entitiesTuples: TupleSource<DB, MemberedState> = {
  // Names the locks its drains take, not a type in FGA: `object` does that.
  type: "entities",
  object: (id, { type }) => `${type}:${id}`,

  async read(db, ids) {
    const states = new Map<string, MemberedState>();
    for (const type of ["operations_team", "payroll_provider"] as const) {
      const { records, members } = await readers[type](db, ids);
      for (const { id } of records) {
        states.set(id, {
          type,
          members: members
            .filter((member) => member.id === id)
            .map(({ email }) => email),
        });
      }
    }
    return states;
  },

  related: (id, { type, members }) =>
    members.flatMap((email) => {
      const user = knownUserObject(email);
      return user
        ? [{ user, relation: "member", object: `${type}:${id}` }]
        : [];
    }),

  grants: [
    {
      object: "app:files",
      relation: "operations_member",
      emails: membersOfA("operations_team"),
      // A member of any Payroll team, the one Team kind whose members
      // exchange files (ADR 0123), Archived ones included.
      async holding(db, emails) {
        const rows = await db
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
          .where("kind", "=", "payroll")
          .execute();
        return rows.map(({ email }) => email);
      },
    },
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
