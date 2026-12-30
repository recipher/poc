import type { Result } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { DayCount } from "../lib/day-counts.ts";
import type { WorkerLeaveYears } from "../lib/leave-year.ts";
import {
  type LeaveYearUnit,
  settingsCountedIn,
  workingUnitOf,
} from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import { readLeaveYears } from "./closed-years.server.ts";
import {
  effectivePolicies,
  policyWorkerColumns,
} from "./effective-policies.server.ts";
import { lockWorker } from "./time-off-core.server.ts";

export interface TypePerLeaveYear {
  country: Country;
  leaveYears: WorkerLeaveYears;
  dayCount: DayCount | undefined;
}

/**
 * The Worker in use with `workerId`, with their Effective Policy, or nothing.
 * It takes the Worker's lock for the rest of `trx`, so that a corrected Start
 * date can't be moving the Leave years an amount is for, which would leave it
 * behind (ADR 0104), nor a Type be coming into calendar days, read after it.
 */
export async function lockedWorkerPolicy(
  trx: Transaction<DB>,
  workerId: string,
) {
  if (!ulid.test(workerId)) return undefined;
  await lockWorker(trx, workerId);
  const { policyOf } = await effectivePolicies(trx);
  const worker = await trx
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [...policyWorkerColumns(eb)])
    .where("workerCopies.id", "=", workerId)
    .where("workerCopies.archived", "=", false)
    .executeTakeFirst();
  if (!worker) return undefined;
  const policy = policyOf(worker);
  return {
    country: worker.country,
    policy,
    leaveYears: () =>
      readLeaveYears(trx, { ...worker, id: workerId }, policy.leaveYear),
  };
}

/**
 * What the Worker with `workerId` may be given of the Type with `typeId` in
 * `unit`, for an Adjustment or a Yearly addition, which both need the Type to
 * count per Leave year in it, for a Worker in use, under their lock.
 */
export async function lockedTypePerLeaveYear(
  trx: Transaction<DB>,
  {
    workerId,
    typeId,
    unit,
  }: { workerId: string; typeId: string; unit: LeaveYearUnit },
): Promise<
  Result<TypePerLeaveYear, "workerNotFound" | "typeNotCounted" | "wrongUnit">
> {
  const worker = await lockedWorkerPolicy(trx, workerId);
  if (!worker) return { ok: false, failure: "workerNotFound" };
  const offered = worker.policy.types.find(({ type }) => type.id === typeId);
  if (offered?.settings.counting.per !== "leaveYear") {
    return { ok: false, failure: "typeNotCounted" };
  }
  if (workingUnitOf(offered.settings) !== unit) {
    return { ok: false, failure: "wrongUnit" };
  }
  return {
    ok: true,
    value: {
      country: worker.country,
      leaveYears: await worker.leaveYears(),
      dayCount: settingsCountedIn(offered.settings).dayCount,
    },
  };
}

/** Whether a Carry-over of the Worker's Type closed the Leave year that starts on `start`. */
export async function isYearClosed(
  db: Kysely<DB>,
  { workerId, typeId }: { workerId: string; typeId: string },
  start: string,
) {
  const closed = await db
    .selectFrom("carryOvers")
    .select("id")
    .where("workerId", "=", workerId)
    .where("typeId", "=", typeId)
    .where("yearFirstDay", "<=", start)
    .where("yearLastDay", ">=", start)
    .executeTakeFirst();
  return closed !== undefined;
}
