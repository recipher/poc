import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { pausingTimeOff } from "../lib/accrual.ts";
import { type Balance, balancesOf } from "../lib/balances.ts";
import { effectivePolicy, proRateByOf } from "../lib/effective-policy.ts";
import { floatingOf } from "../lib/floating-holidays.ts";
import {
  leaveYearAfter,
  leaveYearHolding,
  leaveYearsOf,
} from "../lib/leave-year.ts";
import { readCarryOvers } from "./carry-overs.server.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import type { PoliciesData } from "./policies-data.ts";
import type { TimeOffReads } from "./time-off-reads.server.ts";

/**
 * The first Balance on the cards of each Worker with `workerIds`, in the
 * Leave year `today` falls in, by Worker, as `TimeOffReads.firstBalances`
 * says.
 */
export async function readFirstBalances(
  db: Kysely<DB>,
  {
    policies,
    timeOff,
  }: {
    policies: Pick<PoliciesData, "policiesInUse" | "listTypes">;
    timeOff: Pick<TimeOffReads, "standingDays" | "standingTimeOff">;
  },
  workerIds: readonly string[],
  today: string,
): Promise<Map<string, Omit<Balance, "yearEnd">>> {
  if (workerIds.length === 0) return new Map();
  const [workers, inUse, types, adjustments, carryOvers, held] =
    await Promise.all([
      db
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select([
          "workerCopies.id",
          "workerCopies.country",
          "workerCopies.accountId",
          "workerCopies.startDate",
          "workerCopies.serviceDate",
          "workerCopies.leavingDate",
          "accountCopies.archived as accountArchived",
        ])
        .where(
          "workerCopies.id",
          "=",
          sql<string>`any(${[...workerIds]}::text[])`,
        )
        .execute(),
      policies.policiesInUse(),
      policies.listTypes(),
      readAdjustments(db, workerIds),
      readCarryOvers(db, workerIds),
      readHeldHolidays(db, workerIds),
    ]);
  const each = await Promise.all(
    workers.map(async (worker) => {
      const policy = effectivePolicy({
        policies: inUse,
        types,
        worker,
        accountArchived: worker.accountArchived ?? false,
      });
      const first = policy.types.find(
        ({ settings }) => settings.counting.per === "leaveYear",
      );
      const calendar = held.get(worker.id);
      if (!first || !calendar) return [];
      const ofWorker = ({ workerId }: { workerId: string }) =>
        workerId === worker.id;
      const closed = carryOvers.filter(ofWorker);
      const leaveYears = leaveYearsOf({
        leaveYear: policy.leaveYear,
        startDate: worker.startDate,
        carryOvers: closed,
      });
      const leaveYear = leaveYearHolding(leaveYears, today);
      const { start } = leaveYear.bounds;
      // The next too, which one that gives nothing yet waits for.
      const { end } = leaveYearAfter(leaveYears, leaveYear.bounds).bounds;
      const [days, pausing] = await Promise.all([
        timeOff.standingDays(worker.id, start, end, today),
        pausingTimeOff(
          policy,
          { start, end },
          (from, to) => timeOff.standingTimeOff(worker.id, from, to),
          closed,
        ),
      ]);
      const [balance] = balancesOf({
        leaveYear,
        leaveYears,
        types: [first],
        startDate: worker.startDate,
        serviceDate: worker.serviceDate,
        leavingDate: worker.leavingDate,
        days,
        pausing,
        today,
        adjustments: adjustments.filter(ofWorker),
        carryOvers: closed,
        floatingInto: floatingOf(policy, calendar),
        standardDay: policy.standardDay.minutes,
        ...proRateByOf(policy, calendar),
      });
      return balance ? [[worker.id, balance] as const] : [];
    }),
  );
  return new Map(each.flat());
}
