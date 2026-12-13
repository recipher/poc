import { contains } from "@poc/db";
import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db/paging";
import type { Asker, Viewable } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type ExpressionBuilder, type Kysely, sql } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";

/** Which page of which Workers the list shows. */
export interface WorkerSearch {
  /** The Worker ids FGA lets the User view, or `"all"` for an Administrator. */
  visible: Viewable;
  /** Only Archived Workers, rather than only those in use. */
  archived?: boolean;
  page?: number;
  size?: number;
}

/** What Time's loaders read, from its Copies, as `time_app`. Nothing writes. */
export type TimeData = ReturnType<typeof createTimeData>;

/** A Worker as the list shows them, with their Account from the Copy, if it holds it. */
export type ListedWorker = Awaited<
  ReturnType<TimeData["searchWorkers"]>
>["workers"][number];

/** A Worker as their page shows them. */
export type FoundWorker = NonNullable<
  Awaited<ReturnType<TimeData["findWorker"]>>
>;

/** Each route's `TimeData`, which the root middleware sets for the request. */
export const timeDataContext = createContext<TimeData>();

/** The columns of a Worker the list and their page read. */
const columns = [
  "workerCopies.id",
  "workerCopies.name",
  "workerCopies.role",
  "workerCopies.status",
  "workerCopies.country",
  "workerCopies.region",
  "workerCopies.accountId",
  "workerCopies.payGroupId",
  "workerCopies.archived",
] as const;

/** A Worker's Account from the Copy, or `null` when it doesn't hold it. */
function account(eb: ExpressionBuilder<DB, "workerCopies">) {
  return jsonObjectFrom(
    eb
      .selectFrom("accountCopies")
      .select(["name", "country", "archived"])
      .whereRef("accountCopies.id", "=", "workerCopies.accountId"),
  ).as("account");
}

/**
 * A Worker's Pay group from the Copies, with its Legal Entity, or `null`
 * when they have none or the Copy doesn't hold it; its Legal Entity is
 * `null` when the Copy doesn't hold that.
 */
function payGroup(eb: ExpressionBuilder<DB, "workerCopies">) {
  return jsonObjectFrom(
    eb
      .selectFrom("payGroupCopies")
      .select([
        "payGroupCopies.id",
        "payGroupCopies.name",
        "payGroupCopies.legalEntityId",
        "payGroupCopies.archived",
      ])
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom("legalEntityCopies")
            .select(["legalName", "accountId", "archived"])
            .whereRef(
              "legalEntityCopies.id",
              "=",
              "payGroupCopies.legalEntityId",
            ),
        ).as("legalEntity"),
      )
      .whereRef("payGroupCopies.id", "=", "workerCopies.payGroupId"),
  ).as("payGroup");
}

/** Time's `TimeData` on `db`, as `time_app`. */
export function createTimeData(db: Kysely<DB>) {
  return {
    /**
     * The Workers FGA lets the User `asker` asks for view (ADR 0035):
     * `"all"` for an Administrator, after one Check, else their ids, cached
     * in Time's database for 5 minutes. Throws `FgaUnavailable` when FGA
     * doesn't answer and nothing is cached: it fails closed.
     */
    async viewableWorkers(asker: Asker) {
      return asker.listViewable("worker", listCache(db));
    },

    /**
     * The Workers FGA says the User `asker` asks for may manage the time of
     * (`can_manage_time`), cached per User in Time's database for 5 minutes
     * (ADR 0035). An Administrator manages every Worker's, so ask only
     * someone else. Throws `FgaUnavailable` when FGA doesn't answer and
     * nothing is cached.
     */
    async managedWorkers(asker: Asker) {
      return asker.listViewable("worker", listCache(db), {
        relation: "can_manage_time",
      });
    },

    /**
     * The ids of the Workers in Time's Copy whose email is `email`, ignoring
     * case, the ones in use first: a Worker's email is its Owner's
     * (`packages/worker/README.md`). Copies lag, so FGA decides whether
     * the User owns one.
     */
    async workerIdsByEmail(email: string) {
      const workers = await db
        .selectFrom("workerCopies")
        .select("id")
        .where(sql<string>`lower(email)`, "=", email.toLowerCase())
        .orderBy("archived")
        .orderBy("id")
        .execute();
      return workers.map(({ id }) => id);
    },

    /**
     * Which of the Workers with `ids` Time's Copy holds, Archived included:
     * FGA may know a Worker before the Copy does.
     */
    async heldWorkerIds(ids: readonly string[]) {
      if (ids.length === 0) return [];
      const held = await db
        .selectFrom("workerCopies")
        .select("id")
        .where("id", "=", sql<string>`any(${ids}::text[])`)
        .orderBy("id")
        .execute();
      return held.map(({ id }) => id);
    },

    /**
     * The page `page` (the last, if past it) of `size` Workers among
     * `visible` whose name or role contains `query`, by name, in use or,
     * with `archived`, only Archived, and how many pages there are.
     */
    async searchWorkers(
      query: string,
      { visible, archived = false, page = 1, size = pageSize }: WorkerSearch,
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("workerCopies")
        .$if(visible !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${visible}::text[])`),
        )
        .where("archived", "=", archived)
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("name", "ilike", pattern!),
              eb("role", "ilike", pattern!),
            ]),
          ),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const workers = await matching
        .select(columns)
        .select(account)
        .orderBy("name")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { workers, page: shown, pages };
    },

    /**
     * The Worker with `id`, with their Account and Pay group from the
     * Copies, or `undefined` when the Copy doesn't hold them.
     */
    async findWorker(id: string) {
      return db
        .selectFrom("workerCopies")
        .select(columns)
        .select(account)
        .select(payGroup)
        .where("id", "=", id)
        .executeTakeFirst();
    },
  };
}
