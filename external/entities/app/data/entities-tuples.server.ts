// What Entities' tuple outbox drains to FGA (ADRs 0034, 0109): each
// Operations team's `platform` and its members, and their membership of the
// Files App, `app:files#operations_member`, which they keep while they're a
// member of any team. The outbox and this source are made for every kind of
// record Entities keeps members of: a state says which kind it is.
import { userObject } from "@poc/fga";
import type { TupleSource } from "@poc/fga/server";

import type { DB } from "../../db/types.ts";

/** The kinds of record Entities keeps members of, by their type in FGA. */
export type MemberedType = "operations_team";

/**
 * The part of a record its tuples are made from, as the triggers put it in
 * the tuple outbox (`2026122800_create_operations_team_members`): its type
 * in FGA, and the emails of members. A row from a change to one member
 * names that email alone, whether they joined or left; a read names every
 * member there is now.
 */
export interface MemberedState {
  type: MemberedType;
  members: string[];
}

/** The User `email` is to FGA, or undefined if FGA can't know them. */
function knowable(email: string): string | undefined {
  try {
    return userObject(email);
  } catch {
    return undefined;
  }
}

/** Entities' tuple source, for its drains, sweep and migrator. */
export const entitiesTuples: TupleSource<DB, MemberedState> = {
  // Names the locks its drains take, not a type in FGA: `object` does that.
  type: "entities",
  object: (id, { type }) => `${type}:${id}`,

  async read(db, ids) {
    const teams = await db
      .selectFrom("operationsTeams")
      .select("id")
      .where("id", "in", ids)
      .execute();
    const members = await db
      .selectFrom("operationsTeamMembers")
      .select(["operationsTeamId", "email"])
      .where("operationsTeamId", "in", ids)
      .where("removed", "=", false)
      .orderBy("email")
      .execute();
    return new Map(
      teams.map(({ id }) => [
        id,
        {
          type: "operations_team" as const,
          members: members
            .filter(({ operationsTeamId }) => operationsTeamId === id)
            .map(({ email }) => email),
        },
      ]),
    );
  },

  related: (id, { type, members }) =>
    members.flatMap((email) => {
      const user = knowable(email);
      return user
        ? [{ user, relation: "member", object: `${type}:${id}` }]
        : [];
    }),

  grants: [
    {
      object: "app:files",
      relation: "operations_member",
      emails: ({ type, members }) =>
        type === "operations_team" ? members : [],
      // A member of any team, Archived ones included.
      async holding(db, emails) {
        const rows = await db
          .selectFrom("operationsTeamMembers")
          .select("email")
          .distinct()
          .where("email", "in", emails)
          .where("removed", "=", false)
          .execute();
        return rows.map(({ email }) => email);
      },
    },
  ],

  async ids(db) {
    const rows = await db
      .selectFrom("operationsTeams")
      .select("id")
      .orderBy("id")
      .execute();
    return rows.map(({ id }) => id);
  },
};
