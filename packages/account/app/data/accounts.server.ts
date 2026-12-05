import { contains, newId, type Author, type Result } from "@poc/db";
import { sql, type Kysely, type Selectable } from "kysely";
import { createContext } from "react-router";

import type { Accounts, DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";

/** An Account as the pages show one: no audit columns. */
export type Account = Pick<
  Selectable<Accounts>,
  | "id"
  | "name"
  | "country"
  | "plan"
  | "status"
  | "owner"
  | "customerSince"
  | "seats"
  | "archived"
>;

/** What Account's loaders read and its actions write, for one request's User. */
export interface AccountData {
  /**
   * The Accounts whose name or owner contains `query`, ignoring case, by
   * name. Everyone for a blank query. Leaves Archived Accounts out, or, with
   * `archived`, lists only them.
   */
  searchAccounts(
    query: string,
    options?: { archived?: boolean },
  ): Promise<Account[]>;
  /** The Account with `id`, or `undefined` if there's none. */
  findAccount(id: string | undefined): Promise<Account | undefined>;
  /** Adds an Account with a new id, by the User. */
  addAccount(input: AccountInput): Promise<Result<Account>>;
  /**
   * Replaces every field of the Account with `id`, by the User. An edit that
   * changes nothing writes nothing, leaving its last change as it was. An
   * Archived Account is read-only.
   */
  editAccount(
    id: string,
    input: AccountInput,
  ): Promise<Result<Account, "notFound" | "archived">>;
  /**
   * Archives the Account with `id`, by the User: it leaves the list but still
   * opens by its id. Archiving an Archived Account writes nothing.
   */
  archiveAccount(id: string): Promise<Result<Account, "notFound">>;
  /**
   * Restores the Archived Account with `id` to the list, by the User.
   * Restoring an Account that isn't Archived writes nothing.
   */
  restoreAccount(id: string): Promise<Result<Account, "notFound">>;
}

const columns = [
  "id",
  "name",
  "country",
  "plan",
  "status",
  "owner",
  "customerSince",
  "seats",
  "archived",
] as const;

/**
 * Account's data, read as `author`. Keeps only the Author's id, name and
 * email, never their roles, for when writes record who made them.
 */
export function createAccountData(db: Kysely<DB>, author: Author): AccountData {
  // What writes record as the Author: a User from `getUser` also carries
  // roles, which must never be stored.
  const by: Author = { id: author.id, name: author.name, email: author.email };

  return {
    async searchAccounts(query, { archived = false } = {}) {
      const pattern = contains(query);
      let select = db
        .selectFrom("accounts")
        .select(columns)
        .where("archived", "=", archived)
        .orderBy("name");
      if (pattern) {
        select = select.where((eb) =>
          eb.or([eb("name", "ilike", pattern), eb("owner", "ilike", pattern)]),
        );
      }
      return select.execute();
    },

    async findAccount(id) {
      if (id === undefined) return undefined;
      return db
        .selectFrom("accounts")
        .select(columns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async addAccount(input) {
      return db.transaction().execute(async (trx) => {
        const account = await trx
          .insertInto("accounts")
          .values({ id: newId(), ...input, createdBy: by, updatedBy: by })
          .returning(columns)
          .executeTakeFirstOrThrow();
        return { ok: true, value: account };
      });
    },

    async editAccount(id, input) {
      return db.transaction().execute(async (trx) => {
        const current = await trx
          .selectFrom("accounts")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { ok: false, failure: "notFound" };
        if (current.archived) return { ok: false, failure: "archived" };
        if (sameFields(current, input)) return { ok: true, value: current };

        const account = await trx
          .updateTable("accounts")
          .set({ ...input, updatedAt: sql`now()`, updatedBy: by })
          .where("id", "=", id)
          .returning(columns)
          .executeTakeFirstOrThrow();
        return { ok: true, value: account };
      });
    },

    async archiveAccount(id) {
      return setArchived(id, true);
    },

    async restoreAccount(id) {
      return setArchived(id, false);
    },
  };

  /** Archives or restores the Account with `id`, writing only a change. */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<Account, "notFound">> {
    return db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("accounts")
        .select(columns)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived === archived) return { ok: true, value: current };

      const account = await trx
        .updateTable("accounts")
        .set({ archived, updatedAt: sql`now()`, updatedBy: by })
        .where("id", "=", id)
        .returning(columns)
        .executeTakeFirstOrThrow();
      return { ok: true, value: account };
    });
  }
}

/** Whether `input` would leave every field of `account` as it is. */
function sameFields(account: Account, input: AccountInput) {
  return (Object.keys(input) as (keyof AccountInput)[]).every(
    (field) => account[field] === input[field],
  );
}

/**
 * The request's `AccountData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const accountDataContext = createContext<AccountData>();
