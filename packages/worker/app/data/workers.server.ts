import { contains, type Author } from "@poc/db";
import type { Kysely, Selectable } from "kysely";
import { createContext } from "react-router";

import type { DB, Workers } from "../../db/types.ts";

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
>;

/** What Worker's loaders read, for one request's User. */
export interface WorkerData {
  /** The Workers whose name or role contains `query`, ignoring case, by name. Everyone for a blank query. */
  searchWorkers(query: string): Promise<Worker[]>;
  /** The Worker with `id`, or `undefined` if there's none. */
  findWorker(id: string | undefined): Promise<Worker | undefined>;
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
] as const;

/**
 * Worker's data, read as `author`. Keeps only the Author's id, name and
 * email, never their roles, for when writes record who made them.
 */
export function createWorkerData(db: Kysely<DB>, author: Author): WorkerData {
  // What writes will record as the Author: a User from `getUser` also
  // carries roles, which must never be stored.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- no writes yet
  const by: Author = { id: author.id, name: author.name, email: author.email };

  return {
    async searchWorkers(query) {
      const pattern = contains(query);
      let select = db.selectFrom("workers").select(columns).orderBy("name");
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
  };
}

/**
 * The request's `WorkerData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const workerDataContext = createContext<WorkerData>();
