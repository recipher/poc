/**
 * What Home's summaries (`app/home/`, ADR 0107) read beside what Time's
 * pages do: how much of a Worker's is near enough its end to be reminded
 * of, by the reminders' own rules (ADR 0074), and of a manager's Workers,
 * who they are and what of theirs is to decide or open. Whom the User
 * manages is the caller's to ask.
 */
import type { Viewable } from "@poc/fga";
import { type Kysely, sql } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { countExpiringCarryOvers } from "./carry-over-reminders.server.ts";
import {
  countUnbookedRequirements,
  countUnbookedRequirementsAmong,
} from "./requirement-reminders.server.ts";
import {
  type TimeOff,
  timeOffOf,
  timeOffQuery,
} from "./time-off-core.server.ts";
import type { WorkerPolicy } from "./time-off-reads.server.ts";
import { requestsOfOthers } from "./workers.server.ts";

/** An Account, as Home names it. */
export interface HomeAccount {
  id: string;
  name: string;
}

/** A Worker of a manager's, with the Account they're on. */
export interface ManagedWorker {
  id: string;
  name: string;
  account: HomeAccount;
}

/** Time off with its counted days' minutes, what a Type in hours is in. */
export type TimeOffInMinutes = TimeOff & { minutes: number };

/** What Home's summaries read of their own. */
export interface HomeData {
  /** `countExpiringCarryOvers`, of the Worker with `workerId`. */
  expiringCarryOvers(workerId: string, today: string): Promise<number>;
  /** `countUnbookedRequirements`, of a Worker with their Effective Policy. */
  unbookedRequirements(
    found: Pick<WorkerPolicy, "worker" | "policy">,
    today: string,
  ): Promise<number>;
  /** Those of the Accounts with `ids` in use that Time's Copy holds, by name. */
  accountsInUse(ids: Viewable): Promise<HomeAccount[]>;
  /** The Workers in use on `accounts` that are among `managed`. */
  workersOn(
    accounts: readonly HomeAccount[],
    managed: Viewable,
  ): Promise<ManagedWorker[]>;
  /**
   * How many requests the Workers with `workerIds` have to decide, and the
   * `size` of them that start soonest.
   */
  requestsOf(
    workerIds: readonly string[],
    size: number,
  ): Promise<{ count: number; soonest: TimeOffInMinutes[] }>;
  /** Those of the Workers with `workerIds` with Open Absence. */
  openlyAbsent(workerIds: readonly string[]): Promise<string[]>;
  /** The Time off with `ids`, by id. */
  timeOffWith(ids: readonly string[]): Promise<Map<string, TimeOff>>;
  /** `countUnbookedRequirementsAmong`, of the Workers with `workerIds`. */
  unbookedRequirementsAmong(
    workerIds: readonly string[],
    today: string,
  ): Promise<number>;
}

/** Each request's `HomeData`, which the root middleware sets. */
export const homeDataContext = createContext<HomeData>();

const anyOf = (ids: readonly string[]) => sql<string>`any(${[...ids]}::text[])`;

export const createHomeData = (db: Kysely<DB>): HomeData => ({
  expiringCarryOvers: (workerId, today) =>
    countExpiringCarryOvers(db, workerId, today),
  unbookedRequirements: (found, today) =>
    countUnbookedRequirements(db, found, today),

  accountsInUse: (ids) =>
    db
      .selectFrom("accountCopies")
      .select(["id", "name"])
      .where("archived", "=", false)
      .$if(ids !== "all", (qb) => qb.where("id", "=", anyOf(ids as string[])))
      .orderBy("name")
      .orderBy("id")
      .execute(),

  async workersOn(accounts, managed) {
    const byId = new Map(accounts.map((account) => [account.id, account]));
    const rows = await db
      .selectFrom("workerCopies")
      .select(["id", "name", "accountId"])
      .where("archived", "=", false)
      .where("accountId", "=", anyOf([...byId.keys()]))
      .$if(managed !== "all", (qb) =>
        qb.where("id", "=", anyOf(managed as string[])),
      )
      .execute();
    return rows.flatMap(({ id, name, accountId }) => {
      const account = accountId === null ? undefined : byId.get(accountId);
      return account ? [{ id, name, account }] : [];
    });
  },

  async requestsOf(workerIds, size) {
    if (workerIds.length === 0) return { count: 0, soonest: [] };
    // The caller's `workerIds` leave out the User's own.
    const requests = requestsOfOthers(db, []).where(
      "timeOff.workerId",
      "=",
      anyOf(workerIds),
    );
    const [{ count }, rows] = await Promise.all([
      requests
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow(),
      timeOffQuery(db)
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .select((eb) =>
          eb
            .selectFrom("timeOffDays")
            .select((days) => days.fn.sum<string>("minutes").as("minutes"))
            .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
            .as("minutes"),
        )
        .where("timeOff.id", "in", requests.select("timeOff.id"))
        .orderBy("timeOff.firstDay")
        .orderBy("workerCopies.name")
        .orderBy("timeOff.id")
        .limit(size)
        .execute(),
    ]);
    return {
      count: Number(count),
      soonest: (await timeOffOf(db, rows)).map(({ minutes, ...row }) => ({
        ...row,
        minutes: Number(minutes ?? 0),
      })),
    };
  },

  async openlyAbsent(workerIds) {
    if (workerIds.length === 0) return [];
    // One at most each.
    const rows = await db
      .selectFrom("timeOff")
      .select("workerId")
      .where("workerId", "=", anyOf(workerIds))
      .where("state", "=", "recorded")
      .where("lastDay", "is", null)
      .execute();
    return rows.map(({ workerId }) => workerId);
  },

  async timeOffWith(ids) {
    if (ids.length === 0) return new Map();
    const rows = await timeOffQuery(db)
      .where("timeOff.id", "=", anyOf(ids))
      .execute();
    return new Map((await timeOffOf(db, rows)).map((row) => [row.id, row]));
  },

  unbookedRequirementsAmong: (workerIds, today) =>
    countUnbookedRequirementsAmong(db, workerIds, today),
});
