import { contains, newId, type Author, type Result } from "@poc/db";
import {
  workerDetailTypes,
  workerSource,
  type Change,
  type WorkerRecord,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { sql, type Kysely, type Selectable, type Transaction } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import { createContext } from "react-router";

import type { AccountCopies, DB, Workers } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";

/** A Worker as the pages show one: no audit columns. */
export type Worker = Pick<
  Selectable<Workers>,
  | "id"
  | "name"
  | "role"
  | "status"
  | "location"
  | "country"
  | "email"
  | "startDate"
  | "accountId"
  | "archived"
>;

/**
 * The Account a Worker works for, as Worker's Copy of Accounts knows it.
 */
export type WorkerAccount = Pick<
  Selectable<AccountCopies>,
  "id" | "name" | "country" | "archived"
>;

/**
 * A Worker as its pages show one: with its Account, or `null` if it has
 * none or the Copy doesn't know its `accountId`.
 */
export type WorkerWithAccount = Worker & { account: WorkerAccount | null };

/** An Account a Worker may be assigned to. */
export type AssignableAccount = Pick<Selectable<AccountCopies>, "id" | "name">;

/** What Worker's loaders read and its actions write, for one request's User. */
export interface WorkerData {
  /**
   * The Workers whose name or role contains `query`, ignoring case, by name.
   * Everyone for a blank query. Leaves Archived Workers out, or, with
   * `archived`, lists only them.
   */
  searchWorkers(
    query: string,
    options?: { archived?: boolean },
  ): Promise<WorkerWithAccount[]>;
  /** The Worker with `id`, or `undefined` if there's none. */
  findWorker(id: string | undefined): Promise<WorkerWithAccount | undefined>;
  /**
   * The Accounts in Worker's Copy that a Worker may be assigned to: every
   * one that isn't Archived, by name.
   */
  listAccounts(): Promise<AssignableAccount[]>;
  /**
   * Adds a Worker with a new id, by the User. `emailTaken` if another Worker
   * has its email, ignoring case. `accountUnavailable` if its Account isn't
   * in the Copy or is Archived.
   */
  addWorker(
    input: WorkerInput,
  ): Promise<Result<Worker, "emailTaken" | "accountUnavailable">>;
  /**
   * Replaces every field of the Worker with `id`, by the User. An edit that
   * changes nothing writes nothing, leaving its last change as it was.
   * `emailTaken` if another Worker has its email, ignoring case. An
   * Archived Worker is read-only. `accountUnavailable` if its Account isn't
   * in the Copy or is Archived, unless it's the one the Worker has already.
   */
  editWorker(
    id: string,
    input: WorkerInput,
  ): Promise<
    Result<
      Worker,
      "notFound" | "archived" | "emailTaken" | "accountUnavailable"
    >
  >;
  /**
   * Archives the Worker with `id`, by the User: it leaves the list but still
   * opens by its id. Archiving an Archived Worker writes nothing.
   */
  archiveWorker(id: string): Promise<Result<Worker, "notFound">>;
  /**
   * Restores the Archived Worker with `id` to the list, by the User.
   * Restoring a Worker that isn't Archived writes nothing.
   */
  restoreWorker(id: string): Promise<Result<Worker, "notFound">>;
}

const columns = [
  "id",
  "name",
  "role",
  "status",
  "location",
  "country",
  "email",
  "startDate",
  "accountId",
  "archived",
] as const;

/** The row a write returns, for its Event: every column but `created_*`. */
const written = [...columns, "version", "updatedAt", "updatedBy"] as const;

type Written = Pick<Selectable<Workers>, (typeof written)[number]>;

/** What a write did: its result, and, for a real change, the row it wrote. */
interface Outcome<R> {
  result: R;
  change?: { kind: Change; worker: Written };
}

/**
 * Worker's data, read and written as `author`. Keeps only the Author's id,
 * name and email, never their roles, for when writes record who made them.
 *
 * A write that changes something bumps the Worker's `version` and adds its
 * Event to the outbox in its own transaction, then, once that commits,
 * drains the outbox to `publisher`. A failed or slow drain is logged and
 * leaves the Event for the sweep: the write still succeeds.
 */
export function createWorkerData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher,
): WorkerData {
  // What writes record as the Author: a User from `getUser` also carries
  // roles, which must never be stored.
  const by: Author = { id: author.id, name: author.name, email: author.email };

  /** What every real change sets besides its fields. */
  const change = () => ({
    updatedAt: sql<Date>`now()`,
    updatedBy: by,
    version: sql<number>`version + 1`,
  });

  /** Workers with their Account from the Copy, if it knows it. */
  const withAccount = () =>
    db
      .selectFrom("workers")
      .select(columns)
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom("accountCopies")
            .select(["id", "name", "country", "archived"])
            .whereRef("accountCopies.id", "=", "workers.accountId"),
        ).as("account"),
      );

  return {
    async searchWorkers(query, { archived = false } = {}) {
      const pattern = contains(query);
      let select = withAccount()
        .where("archived", "=", archived)
        .orderBy("name");
      if (pattern) {
        select = select.where((eb) =>
          eb.or([eb("name", "ilike", pattern), eb("role", "ilike", pattern)]),
        );
      }
      return select.execute();
    },

    async findWorker(id) {
      if (id === undefined) return undefined;
      return withAccount().where("id", "=", id).executeTakeFirst();
    },

    async listAccounts() {
      return db
        .selectFrom("accountCopies")
        .select(["id", "name"])
        .where("archived", "=", false)
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async addWorker(input) {
      return emailUnique(() =>
        announcing(
          async (
            trx,
          ): Promise<Outcome<Result<Worker, "accountUnavailable">>> => {
            if (!(await mayWorkFor(trx, input.accountId))) {
              return { result: { ok: false, failure: "accountUnavailable" } };
            }
            const worker = await trx
              .insertInto("workers")
              .values({ id: newId(), ...input, createdBy: by, updatedBy: by })
              .returning(written)
              .executeTakeFirstOrThrow();
            return {
              result: { ok: true, value: shown(worker) },
              change: { kind: "added", worker },
            };
          },
        ),
      );
    },

    async editWorker(id, input) {
      return emailUnique(() =>
        announcing(
          async (
            trx,
          ): Promise<
            Outcome<
              Result<Worker, "notFound" | "archived" | "accountUnavailable">
            >
          > => {
            const current = await trx
              .selectFrom("workers")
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
            if (!(await mayWorkFor(trx, input.accountId, current))) {
              return { result: { ok: false, failure: "accountUnavailable" } };
            }

            const worker = await trx
              .updateTable("workers")
              .set({ ...input, ...change() })
              .where("id", "=", id)
              .returning(written)
              .executeTakeFirstOrThrow();
            return {
              result: { ok: true, value: shown(worker) },
              change: { kind: "changed", worker },
            };
          },
        ),
      );
    },

    async archiveWorker(id) {
      return setArchived(id, true);
    },

    async restoreWorker(id) {
      return setArchived(id, false);
    },
  };

  /** Archives or restores the Worker with `id`, writing only a change. */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<Worker, "notFound">> {
    return announcing(
      async (trx): Promise<Outcome<Result<Worker, "notFound">>> => {
        const current = await trx
          .selectFrom("workers")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: { ok: false, failure: "notFound" } };
        if (current.archived === archived) {
          return { result: { ok: true, value: current } };
        }

        const worker = await trx
          .updateTable("workers")
          .set({ archived, ...change() })
          .where("id", "=", id)
          .returning(written)
          .executeTakeFirstOrThrow();
        return {
          result: { ok: true, value: shown(worker) },
          change: { kind: archived ? "archived" : "restored", worker },
        };
      },
    );
  }

  /**
   * Runs `write` in one transaction, adding the Event for any change it
   * made to the outbox in that transaction, then drains the outbox once it
   * commits. A write that fails or rolls back announces nothing.
   */
  async function announcing<R>(
    write: (trx: Transaction<DB>) => Promise<Outcome<R>>,
  ): Promise<R> {
    const { result, change } = await db.transaction().execute(async (trx) => {
      const outcome = await write(trx);
      if (outcome.change) {
        await addToOutbox(trx, {
          source: workerSource,
          detailType: workerDetailTypes[outcome.change.kind],
          detail: { id: newId(), by, worker: record(outcome.change.worker) },
        });
      }
      return outcome;
    });
    if (change) await drainAfterWrite(db, publisher);
    return result;
  }
}

/** A Worker as a page shows it, from the row a write returned. */
function shown(worker: Written): Worker {
  return Object.fromEntries(
    columns.map((column) => [column, worker[column]]),
  ) as Worker;
}

/** A Worker as its Events carry it. */
function record({ updatedAt, ...worker }: Written): WorkerRecord {
  return { ...worker, updatedAt: updatedAt.toISOString() };
}

/**
 * Whether a Worker may be assigned to the Account with `accountId`: none, the
 * one it has already (though Archived or unknown since), or one in the Copy
 * that isn't Archived.
 */
async function mayWorkFor(
  trx: Transaction<DB>,
  accountId: string | null,
  current?: Worker,
) {
  if (accountId === null || accountId === current?.accountId) return true;
  const account = await trx
    .selectFrom("accountCopies")
    .select("id")
    .where("id", "=", accountId)
    .where("archived", "=", false)
    .executeTakeFirst();
  return account !== undefined;
}

/** Whether `input` would leave every field of `worker` as it is. */
function sameFields(worker: Worker, input: WorkerInput) {
  return (Object.keys(input) as (keyof WorkerInput)[]).every(
    (field) => worker[field] === input[field],
  );
}

/**
 * Runs `write`, turning a clash on `workers_email_key`, the unique index on
 * `lower(email)`, into `emailTaken`. The index decides, so two Users saving
 * the same email at once can't both have it.
 */
async function emailUnique<T>(
  write: () => Promise<T>,
): Promise<T | { ok: false; failure: "emailTaken" }> {
  try {
    return await write();
  } catch (error) {
    if (isEmailTaken(error)) return { ok: false, failure: "emailTaken" };
    throw error;
  }
}

function isEmailTaken(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === "workers_email_key"
  );
}

/**
 * The request's `WorkerData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const workerDataContext = createContext<WorkerData>();
