// Which of a Worker's Leave years have ended for good when their Type
// switches into or out of calendar days, or its Day count (ADR 0119): all but
// those the job has yet to close, whose Carry-over it makes by the days as
// they count now.
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { addDays } from "../lib/days.ts";
import { effectivePolicy, type PolicyLayer } from "../lib/effective-policy.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import {
  leaveYearsBy,
  readClosedYears,
  yearsToClose,
} from "./closed-years.server.ts";
import { readCountingSince } from "./counting-since.server.ts";
import { policyWorkerColumns } from "./effective-policies.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readTypes } from "./types-data.server.ts";

/**
 * The last day of the last Leave year that has ended for good on `today`,
 * for the Type with `typeId`, of each of `workerIds` who was employed in one:
 * by the `before` Policies, and as `makeCarryOvers` would close them, which
 * it does no longer for a Type that `after` stops counting per Leave year.
 */
export async function endedForGood(
  on: Kysely<DB>,
  {
    before,
    after,
    typeId,
    today,
  }: {
    before: readonly PolicyLayer[];
    after: readonly PolicyLayer[];
    typeId: string;
    today: string;
  },
  workerIds: readonly string[],
): Promise<Map<string, string>> {
  if (workerIds.length === 0) return new Map();
  const [workers, types, closed, adjustments, countingSinceOf, { goLive }] =
    await Promise.all([
      on
        .selectFrom("workerCopies")
        .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
        .select((eb) => [
          "workerCopies.id",
          "workerCopies.archived",
          ...policyWorkerColumns(eb),
        ])
        .where(
          "workerCopies.id",
          "=",
          sql<string>`any(${[...workerIds]}::text[])`,
        )
        .execute(),
      readTypes(on),
      readClosedYears(on, workerIds),
      readAdjustments(on, workerIds),
      readCountingSince(on),
      on
        .selectFrom("carryOverGoLive")
        .select("goLive")
        .executeTakeFirstOrThrow(),
    ]);
  return new Map(
    workers.flatMap(({ archived, ...worker }) => {
      const [was, is] = [before, after].map((policies) =>
        effectivePolicy({
          policies,
          types,
          worker,
          accountArchived: worker.accountArchived,
        }),
      );
      const stillCounts = is!.types.some(
        ({ type, settings }) =>
          type.id === typeId && settings.counting.per === "leaveYear",
      );
      const toClose =
        archived || !stillCounts
          ? undefined
          : yearsToClose({
              worker,
              policy: was!,
              closed: closed.get(worker.id) ?? [],
              adjustments: adjustments.filter(
                ({ workerId }) => workerId === worker.id,
              ),
              goLive,
              countingSinceOf,
              today,
            }).find(({ typeIds }) => typeIds.has(typeId));
      const { bounds } =
        toClose?.leaveYear ??
        leaveYearHolding(leaveYearsBy(closed, worker, was!.leaveYear), today);
      return bounds.start > worker.startDate
        ? [[worker.id, addDays(bounds.start, -1)] as const]
        : [];
    }),
  );
}
