import { contains, newId, type Author, type Result } from "@poc/db";
import {
  accountDetailTypes,
  accountSource,
  type AccountRecord,
  type Change,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { sql, type Kysely, type Selectable, type Transaction } from "kysely";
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

/** The row a write returns, for its Event: every column but `created_*`. */
const written = [...columns, "version", "updatedAt", "updatedBy"] as const;

type Written = Pick<Selectable<Accounts>, (typeof written)[number]>;

/** What a write did: its result, and, for a real change, the row it wrote. */
interface Outcome<R> {
  result: R;
  change?: { kind: Change; account: Written };
}

/**
 * Account's data, read and written as `author`. Keeps only the Author's id,
 * name and email, never their roles, for when writes record who made them.
 *
 * A write that changes something bumps the Account's `version` and adds its
 * Event to the outbox in its own transaction, then, once that commits,
 * drains the outbox to `publisher`. A failed or slow drain is logged and
 * leaves the Event for the sweep: the write still succeeds.
 */
export function createAccountData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher,
): AccountData {
  // What writes record as the Author: a User from `getUser` also carries
  // roles, which must never be stored.
  const by: Author = { id: author.id, name: author.name, email: author.email };

  /** What every real change sets besides its fields. */
  const change = () => ({
    updatedAt: sql<Date>`now()`,
    updatedBy: by,
    version: sql<number>`version + 1`,
  });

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
      return announcing(async (trx) => {
        const account = await trx
          .insertInto("accounts")
          .values({ id: newId(), ...input, createdBy: by, updatedBy: by })
          .returning(written)
          .executeTakeFirstOrThrow();
        return {
          result: { ok: true, value: shown(account) },
          change: { kind: "added", account },
        };
      });
    },

    async editAccount(id, input) {
      return announcing(
        async (
          trx,
        ): Promise<Outcome<Result<Account, "notFound" | "archived">>> => {
          const current = await trx
            .selectFrom("accounts")
            .select(columns)
            .where("id", "=", id)
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { result: { ok: false, failure: "notFound" } };
          if (current.archived) {
            return { result: { ok: false, failure: "archived" } };
          }
          if (sameFields(current, input)) {
            return { result: { ok: true, value: current } };
          }

          const account = await trx
            .updateTable("accounts")
            .set({ ...input, ...change() })
            .where("id", "=", id)
            .returning(written)
            .executeTakeFirstOrThrow();
          return {
            result: { ok: true, value: shown(account) },
            change: { kind: "changed", account },
          };
        },
      );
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
    return announcing(
      async (trx): Promise<Outcome<Result<Account, "notFound">>> => {
        const current = await trx
          .selectFrom("accounts")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: { ok: false, failure: "notFound" } };
        if (current.archived === archived) {
          return { result: { ok: true, value: current } };
        }

        const account = await trx
          .updateTable("accounts")
          .set({ archived, ...change() })
          .where("id", "=", id)
          .returning(written)
          .executeTakeFirstOrThrow();
        return {
          result: { ok: true, value: shown(account) },
          change: { kind: archived ? "archived" : "restored", account },
        };
      },
    );
  }

  /**
   * Runs `write` in one transaction, adding the Event for any change it
   * made to the outbox in that transaction, then drains the outbox once it
   * commits. A write that rolls back announces nothing.
   */
  async function announcing<R>(
    write: (trx: Transaction<DB>) => Promise<Outcome<R>>,
  ): Promise<R> {
    const { result, change } = await db.transaction().execute(async (trx) => {
      const outcome = await write(trx);
      if (outcome.change) {
        await addToOutbox(trx, {
          source: accountSource,
          detailType: accountDetailTypes[outcome.change.kind],
          detail: { id: newId(), by, account: record(outcome.change.account) },
        });
      }
      return outcome;
    });
    if (change) await drainAfterWrite(db, publisher);
    return result;
  }
}

/** An Account as a page shows it, from the row a write returned. */
function shown(account: Written): Account {
  return Object.fromEntries(
    columns.map((column) => [column, account[column]]),
  ) as Account;
}

/** An Account as its Events carry it. */
function record({ updatedAt, ...account }: Written): AccountRecord {
  return { ...account, updatedAt: updatedAt.toISOString() };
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
