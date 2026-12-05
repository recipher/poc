import type { Author } from "@poc/db";
import type { Kysely, Selectable } from "kysely";
import { createContext } from "react-router";

import type {
  Activity as ActivityRow,
  DB,
  Stats,
  Week,
} from "../../db/types.ts";

/** A key figure. `value` is preformatted, and `change` is how it moved since last week, such as `+12%`. */
export type Stat = Pick<Selectable<Stats>, "label" | "value" | "change">;

/** Something that happened, `at` a moment. */
export type Activity = Pick<Selectable<ActivityRow>, "id" | "at" | "text">;

/** Jobs completed on a day, named rather than the stored ISO weekday. */
export type DayCount = Pick<Selectable<Week>, "jobs"> & {
  /** `Mon` to `Sun`. */
  day: string;
};

export interface Dashboard {
  stats: Stat[];
  activity: Activity[];
  week: DayCount[];
}

/** What Home's loaders read, for one request's User. */
export interface DashboardData {
  /** The key figures in order, the 10 newest activities, newest first, and the week from Mon to Sun. */
  getDashboard(): Promise<Dashboard>;
}

/** ISO weekdays: 1 is Monday. */
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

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

  return {
    async getDashboard() {
      const [stats, activity, week] = await Promise.all([
        db
          .selectFrom("stats")
          .select(["label", "value", "change"])
          .orderBy("position")
          .execute(),
        db
          .selectFrom("activity")
          .select(["id", "at", "text"])
          .orderBy("at", "desc")
          .limit(10)
          .execute(),
        db.selectFrom("week").select(["day", "jobs"]).orderBy("day").execute(),
      ]);
      return {
        stats,
        activity,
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
