import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { mayPause } from "../lib/accrual.ts";
import { type Balance, balancesOf } from "../lib/balances.ts";
import { effectivePolicy, proRateByOf } from "../lib/effective-policy.ts";
import { floatingOf } from "../lib/floating-holidays.ts";
import {
  leaveYearAfter,
  leaveYearHolding,
  leaveYearsOf,
} from "../lib/leave-year.ts";
import { standingStates } from "../lib/time-off.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import type { PoliciesData } from "./policies-data.ts";
import {
  readStandingDays,
  readTimeOffTouching,
} from "./standing-time-off.server.ts";
import { groupedBy } from "../lib/grouped.ts";

/**
 * The first Balance on the cards of each Worker with `workerIds`, in the
 * Leave year `today` falls in, by Worker, as `TimeOffReads.firstBalances`
 * says: in as many queries for a page of them as for one.
 */
export async function readFirstBalances(
  db: Kysely<DB>,
  policies: Pick<PoliciesData, "policiesInUse" | "listTypes">,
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
  const byWorker = ({ workerId }: { workerId: string }) => workerId;
  const carriedOf = groupedBy(carryOvers, byWorker, (its) => its);
  const adjustmentsOf = groupedBy(adjustments, byWorker, (its) => its);

  const listed = workers.flatMap((worker) => {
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
    const closed = carriedOf.get(worker.id) ?? [];
    const leaveYears = leaveYearsOf({
      leaveYear: policy.leaveYear,
      startDate: worker.startDate,
      carryOvers: closed,
    });
    const leaveYear = leaveYearHolding(leaveYears, today);
    const span = {
      workerId: worker.id,
      from: leaveYear.bounds.start,
      // The next too, which one that gives nothing yet waits for.
      to: leaveYearAfter(leaveYears, leaveYear.bounds).bounds.end,
    };
    return [
      { worker, policy, first, calendar, closed, leaveYears, leaveYear, span },
    ];
  });
  const [days, pausing] = await Promise.all([
    readStandingDays(
      db,
      listed.map(({ span }) => span),
      today,
    ),
    readTimeOffTouching(
      db,
      listed.flatMap(({ policy, closed, span }) =>
        mayPause(policy, closed) ? [span] : [],
      ),
      standingStates,
    ),
  ]);
  return new Map(
    listed.flatMap((each) => {
      const { worker, policy, first, calendar, closed } = each;
      const [balance] = balancesOf({
        leaveYear: each.leaveYear,
        leaveYears: each.leaveYears,
        types: [first],
        startDate: worker.startDate,
        serviceDate: worker.serviceDate,
        leavingDate: worker.leavingDate,
        days: days.get(worker.id)!,
        pausing: pausing.get(worker.id) ?? [],
        today,
        adjustments: adjustmentsOf.get(worker.id) ?? [],
        carryOvers: closed,
        floatingInto: floatingOf(policy, calendar),
        standardDay: policy.standardDay.minutes,
        ...proRateByOf(policy, calendar),
      });
      return balance ? [[worker.id, balance] as const] : [];
    }),
  );
}
