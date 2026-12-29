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

export interface HomeAccount {
  id: string;
  name: string;
}

export interface SummarisedWorker<Whose> {
  id: string;
  name: string;
  whose: Whose;
}

export type ManagedWorker = SummarisedWorker<{ account: HomeAccount }>;

/** Their `account` is `null` when they're Unallocated. */
export type CoveredWorker = SummarisedWorker<{
  account: HomeAccount | null;
  country: string;
}>;

export type TimeOffInMinutes = TimeOff & { minutes: number };

export interface HomeData {
  expiringCarryOvers(workerId: string, today: string): Promise<number>;
  unbookedRequirements(
    found: Pick<WorkerPolicy, "worker" | "policy">,
    today: string,
  ): Promise<number>;
  accountsInUse(ids: Viewable): Promise<HomeAccount[]>;
  workersOn(
    accounts: readonly HomeAccount[],
    managed: Viewable,
  ): Promise<ManagedWorker[]>;
  workersWith(ids: readonly string[]): Promise<CoveredWorker[]>;
  requestsOf(
    workerIds: readonly string[],
    size: number,
  ): Promise<{ count: number; soonest: TimeOffInMinutes[] }>;
  openlyAbsent(workerIds: readonly string[]): Promise<string[]>;
  timeOffWith(ids: readonly string[]): Promise<Map<string, TimeOff>>;
  unbookedRequirementsAmong(
    workerIds: readonly string[],
    today: string,
  ): Promise<number>;
}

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
      return account ? [{ id, name, whose: { account } }] : [];
    });
  },

  async workersWith(ids) {
    if (ids.length === 0) return [];
    const rows = await db
      .selectFrom("workerCopies")
      .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
      .select([
        "workerCopies.id",
        "workerCopies.name",
        "workerCopies.country",
        "workerCopies.accountId",
        "accountCopies.name as accountName",
      ])
      .where("workerCopies.archived", "=", false)
      .where("workerCopies.id", "=", anyOf(ids))
      .execute();
    return rows.map(({ id, name, country, accountId, accountName }) => ({
      id,
      name,
      whose: {
        account:
          accountId === null
            ? null
            : { id: accountId, name: accountName ?? accountId },
        country,
      },
    }));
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
