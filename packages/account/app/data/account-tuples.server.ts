// What Account's tuple outbox drains to FGA (ADR 0034): each Account's
// `platform` and `owner` tuples, its links to its Country's and Region's
// `coverage` (ADR 0123), its Account members' roles on it, its
// Owners' membership of the Account App, `app:account#member`, and its
// members', `app:account#account_member`, its Payroll managers' of
// Entities and Payroll, `app:entities#payroll_manager` and
// `app:payroll#payroll_manager`, and its Workforce managers',
// `app:worker#workforce_manager` (ADR 0062). It also clears the
// cached Account lists (ADR 0035) of the Owners and members it touches.
import { recordCoverage, userObject, type Tuple } from "@poc/fga";
import { type AppGrant, listCache, type TupleSource } from "@poc/fga/server";
import { sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { AccountRole } from "../../db/values.ts";
import type { AccountMember } from "./accounts.server.ts";

/**
 * The part of an Account its tuples are made from, as the triggers put it
 * in the tuple outbox (`2026122000_key_tuple_outbox_by_owner_email`,
 * `2026122400_create_account_members`,
 * `2026122700_link_accounts_to_coverage`): its Owner's email, its Country
 * and Region, and, from a change to its members or a read, its Account
 * members with their roles. A row from a change to the Account itself names
 * no members; a member's row names that member alone, with no roles once
 * they're removed, and no Country or Region.
 */
export interface AccountOwnership {
  ownerEmail: string;
  country?: string;
  region?: string | null;
  members?: AccountMember[];
}

/** The User `email` is to FGA, or undefined if FGA can't know them. */
function knowable(email: string): string | undefined {
  try {
    return userObject(email);
  } catch {
    return undefined;
  }
}

/** Whether a member's row holds a role: a removed member's holds none. */
const holdsARole = sql<boolean>`cardinality(roles) > 0`;

/**
 * Every Account member a state names, whatever their roles, so a grant
 * re-checks a member whose role was taken away too.
 */
const memberEmails = ({ members = [] }: AccountOwnership) =>
  members.map(({ email }) => email);

/**
 * `<object>#<role>`, kept while the User holds `role` on any Account,
 * Archived ones included (ADR 0062).
 */
function roleHolderOf(
  object: string,
  role: AccountRole,
): AppGrant<DB, AccountOwnership> {
  return {
    object,
    relation: role,
    emails: memberEmails,
    async holding(db, emails) {
      const rows = await db
        .selectFrom("accountMembers")
        .select("email")
        .distinct()
        .where("email", "in", emails)
        .where(sql<boolean>`${role} = any(roles)`)
        .execute();
      return rows.map((row) => row.email);
    },
  };
}

/** The Account App's tuple source, for its drains, sweep and migrator. */
export const accountTuples: TupleSource<DB, AccountOwnership> = {
  type: "account",

  async read(db, ids) {
    const rows = await db
      .selectFrom("accounts")
      .select(["id", "ownerEmail", "country", "region"])
      .where("id", "in", ids)
      .execute();
    const members = await db
      .selectFrom("accountMembers")
      .select(["accountId", "email", "roles"])
      .where("accountId", "in", ids)
      .where(holdsARole)
      .orderBy("email")
      .execute();
    return new Map(
      rows.map(({ id, ...account }) => [
        id,
        {
          ...account,
          members: members
            .filter((member) => member.accountId === id)
            .map(({ email, roles }) => ({ email, roles })),
        },
      ]),
    );
  },

  owner: ({ ownerEmail }) => ownerEmail,

  // The Account's coverage, then each member's roles, each a relation of
  // the same name on the Account.
  // A member FGA can't know by their email (with `#` or `:`) gets none, as
  // an Owner gets no `owner` tuple.
  related: (id, { members = [], ...place }): Tuple[] => {
    const object = `account:${id}`;
    return [
      ...recordCoverage(object, place),
      ...members.flatMap(({ email, roles }) => {
        const user = knowable(email);
        return user
          ? roles.map((relation) => ({ user, relation, object }))
          : [];
      }),
    ];
  },

  async owning(db, emails) {
    const owned = sql<string>`lower(trim(owner_email))`;
    const rows = await db
      .selectFrom("accounts")
      .select(owned.as("email"))
      .distinct()
      .where(owned, "in", emails)
      .execute();
    return rows.map((row) => row.email);
  },

  grants: [
    {
      object: "app:account",
      relation: "account_member",
      emails: memberEmails,
      // A member of any Account, Archived ones included.
      async holding(db, emails) {
        const rows = await db
          .selectFrom("accountMembers")
          .select("email")
          .distinct()
          .where("email", "in", emails)
          .where(holdsARole)
          .execute();
        return rows.map((row) => row.email);
      },
    },
    // Entities and Payroll, for a Payroll manager of any Account, and the
    // Worker App, for a Workforce manager of any Account.
    roleHolderOf("app:entities", "payroll_manager"),
    roleHolderOf("app:payroll", "payroll_manager"),
    roleHolderOf("app:worker", "workforce_manager"),
  ],

  async ids(db) {
    const rows = await db
      .selectFrom("accounts")
      .select("id")
      .orderBy("id")
      .execute();
    return rows.map((row) => row.id);
  },

  // An Account's Owners and members before and after are the only Users
  // whose Account lists it changes: the drain gives every one it touched.
  clearLists: (db, emails) => listCache(db).clear(emails),
};
