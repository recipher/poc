/**
 * What Home's summary of a Worker (`app/home/`, ADR 0107) reads beside what
 * Time's pages do: how much of theirs is near enough its end to be reminded
 * of, by the reminders' own rules (ADR 0074).
 */
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { countExpiringCarryOvers } from "./carry-over-reminders.server.ts";
import { countUnbookedRequirements } from "./requirement-reminders.server.ts";
import type { WorkerPolicy } from "./time-off-reads.server.ts";

/** What needs a Worker's attention soon, as Home counts it. */
export interface HomeData {
  /** `countExpiringCarryOvers`, of the Worker with `workerId`. */
  expiringCarryOvers(workerId: string, today: string): Promise<number>;
  /** `countUnbookedRequirements`, of a Worker with their Effective Policy. */
  unbookedRequirements(
    found: Pick<WorkerPolicy, "worker" | "policy">,
    today: string,
  ): Promise<number>;
}

/** Each request's `HomeData`, which the root middleware sets. */
export const homeDataContext = createContext<HomeData>();

export const createHomeData = (db: Kysely<DB>): HomeData => ({
  expiringCarryOvers: (workerId, today) =>
    countExpiringCarryOvers(db, workerId, today),
  unbookedRequirements: (found, today) =>
    countUnbookedRequirements(db, found, today),
});
