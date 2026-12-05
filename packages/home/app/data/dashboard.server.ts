import type { Author } from "@poc/db";
import type { Kysely, Selectable } from "kysely";
import { createContext } from "react-router";

import type { DB, Week } from "../../db/types.ts";

/**
 * A key figure. `value` is preformatted, such as `£48,250`, and `detail` is
 * the line under it: what a counted figure is out of, such as `of 48
 * Workers`, or how a seeded one moved since last week, such as `+12% on last
 * week`.
 */
export interface Stat {
  label: string;
  value: string;
  detail: string;
}

/** Jobs completed on a day, named rather than the stored ISO weekday. */
export type DayCount = Pick<Selectable<Week>, "jobs"> & {
  /** `Mon` to `Sun`. */
  day: string;
};

export interface Dashboard {
  stats: Stat[];
  week: DayCount[];
}

/** What Home's loaders read, for one request's User. */
export interface DashboardData {
  /**
   * The key figures in order, Active workers and Open accounts counted from
   * the Copies first, then the seeded ones, and the week from Mon to Sun.
   */
  getDashboard(): Promise<Dashboard>;
}

/** ISO weekdays: 1 is Monday. */
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const count = new Intl.NumberFormat("en-GB");

/**
 * Home's data, read as `author`. Keeps only the Author's id, name and email,
 * never their roles, for when writes record who made them.
 */
export function createDashboardData(
  db: Kysely<DB>,
  author: Author,
): DashboardData {
  // What writes will record as the Author: a User from `getUser` also
  // carries roles, which must never be stored.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- no writes yet
  const by: Author = { id: author.id, name: author.name, email: author.email };

  /**
   * Of a Copy's records that aren't Archived, how many have one of
   * `statuses`, and how many there are.
   */
  async function tally(
    table: "workerCopies" | "accountCopies",
    statuses: string[],
  ) {
    const { matching, total } = await db
      .selectFrom(table)
      .select((eb) => [
        eb.fn
          .countAll<string>()
          .filterWhere("status", "in", statuses)
          .as("matching"),
        eb.fn.countAll<string>().as("total"),
      ])
      .where("archived", "=", false)
      .executeTakeFirstOrThrow();
    return { matching: Number(matching), total: Number(total) };
  }

  return {
    async getDashboard() {
      const [workers, accounts, seeded, week] = await Promise.all([
        tally("workerCopies", ["Active"]),
        tally("accountCopies", ["Active", "Trial"]),
        db
          .selectFrom("stats")
          .select(["label", "value", "change as detail"])
          .orderBy("position")
          .execute(),
        db.selectFrom("week").select(["day", "jobs"]).orderBy("day").execute(),
      ]);
      return {
        stats: [
          {
            label: "Active workers",
            value: count.format(workers.matching),
            detail: `of ${count.format(workers.total)} Workers`,
          },
          {
            label: "Open accounts",
            value: count.format(accounts.matching),
            detail: `of ${count.format(accounts.total)} Accounts`,
          },
          ...seeded,
        ],
        week: week.map(({ day, jobs }) => ({ day: days[day - 1], jobs })),
      };
    },
  };
}

/**
 * The request's `DashboardData`, which the root middleware sets. Loaders
 * read through it and never touch Kysely.
 */
export const dashboardDataContext = createContext<DashboardData>();
