import { contains, type Author } from "@poc/db";
import type { Kysely, Selectable } from "kysely";
import { createContext } from "react-router";

import type { Accounts, DB } from "../../db/types.ts";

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
>;

/** What Account's loaders read, for one request's User. */
export interface AccountData {
  /** The Accounts whose name or owner contains `query`, ignoring case, by name. Everyone for a blank query. */
  searchAccounts(query: string): Promise<Account[]>;
  /** The Account with `id`, or `undefined` if there's none. */
  findAccount(id: string | undefined): Promise<Account | undefined>;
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
] as const;

/**
 * Account's data, read as `author`. Keeps only the Author's id, name and
 * email, never their roles, for when writes record who made them.
 */
export function createAccountData(db: Kysely<DB>, author: Author): AccountData {
  // What writes will record as the Author: a User from `getUser` also
  // carries roles, which must never be stored.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- no writes yet
  const by: Author = { id: author.id, name: author.name, email: author.email };

  return {
    async searchAccounts(query) {
      const pattern = contains(query);
      let select = db.selectFrom("accounts").select(columns).orderBy("name");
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
  };
}

/**
 * The request's `AccountData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const accountDataContext = createContext<AccountData>();
