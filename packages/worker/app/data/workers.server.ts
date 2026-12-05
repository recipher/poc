import { contains, newId, type Author, type Result } from "@poc/db";
import { sql, type Kysely, type Selectable } from "kysely";
import { createContext } from "react-router";

import type { DB, Workers } from "../../db/types.ts";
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
  | "archived"
>;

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
  ): Promise<Worker[]>;
  /** The Worker with `id`, or `undefined` if there's none. */
  findWorker(id: string | undefined): Promise<Worker | undefined>;
  /**
   * Adds a Worker with a new id, by the User. `emailTaken` if another Worker
   * has its email, ignoring case.
   */
  addWorker(input: WorkerInput): Promise<Result<Worker, "emailTaken">>;
  /**
   * Replaces every field of the Worker with `id`, by the User. An edit that
   * changes nothing writes nothing, leaving its last change as it was.
   * `emailTaken` if another Worker has its email, ignoring case. An
   * Archived Worker is read-only.
   */
  editWorker(
    id: string,
    input: WorkerInput,
  ): Promise<Result<Worker, "notFound" | "archived" | "emailTaken">>;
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
  "archived",
] as const;

/**
 * Worker's data, read as `author`. Keeps only the Author's id, name and
 * email, never their roles, for when writes record who made them.
 */
export function createWorkerData(db: Kysely<DB>, author: Author): WorkerData {
  // What writes record as the Author: a User from `getUser` also carries
  // roles, which must never be stored.
  const by: Author = { id: author.id, name: author.name, email: author.email };

  return {
    async searchWorkers(query, { archived = false } = {}) {
      const pattern = contains(query);
      let select = db
        .selectFrom("workers")
        .select(columns)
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
      return db
        .selectFrom("workers")
        .select(columns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async addWorker(input) {
      return emailUnique(() =>
        db.transaction().execute(async (trx) => {
          const worker = await trx
            .insertInto("workers")
            .values({ id: newId(), ...input, createdBy: by, updatedBy: by })
            .returning(columns)
            .executeTakeFirstOrThrow();
          return { ok: true as const, value: worker };
        }),
      );
    },

    async editWorker(id, input) {
      return emailUnique(() =>
        db
          .transaction()
          .execute(
            async (
              trx,
            ): Promise<
              Result<Worker, "notFound" | "archived" | "emailTaken">
            > => {
              const current = await trx
                .selectFrom("workers")
                .select(columns)
                .where("id", "=", id)
                .forUpdate()
                .executeTakeFirst();
              if (!current) return { ok: false, failure: "notFound" };
              if (current.archived) return { ok: false, failure: "archived" };
              if (sameFields(current, input)) {
                return { ok: true, value: current };
              }

              const worker = await trx
                .updateTable("workers")
                .set({ ...input, updatedAt: sql`now()`, updatedBy: by })
                .where("id", "=", id)
                .returning(columns)
                .executeTakeFirstOrThrow();
              return { ok: true, value: worker };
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
    return db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("workers")
        .select(columns)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived === archived) return { ok: true, value: current };

      const worker = await trx
        .updateTable("workers")
        .set({ archived, updatedAt: sql`now()`, updatedBy: by })
        .where("id", "=", id)
        .returning(columns)
        .executeTakeFirstOrThrow();
      return { ok: true, value: worker };
    });
  }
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
