/** Every request that waits, across Workers: who it waits for is worked out from it. */
import type { Viewable } from "@poc/fga";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { RequestSteps } from "../lib/approval-steps.ts";
import { requestStepsOf } from "./time-off-core.server.ts";

/** A Requested request, with its Worker and what says which step it's at. */
export interface OpenRequest {
  id: string;
  worker: {
    id: string;
    name: string;
    role: string;
    accountId: string | null;
    /** From the Copy, or `null` if it doesn't hold it, or for no Account. */
    accountName: string | null;
  };
  approval: RequestSteps;
}

/** The Requested requests of the Workers `managed`, by first day. */
export async function readOpenRequests(
  on: Kysely<DB>,
  managed: Viewable,
): Promise<OpenRequest[]> {
  if (managed !== "all" && managed.length === 0) return [];
  const rows = await on
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "timeOff.id",
      "timeOff.workerId",
      "timeOff.typeId",
      "timeOff.approvalSteps",
      "timeOff.stepPasses",
      "workerCopies.name",
      "workerCopies.role",
      "workerCopies.accountId",
      "accountCopies.name as accountName",
      eb
        .selectFrom("timeOffDays")
        .select((days) => days.fn.sum<string>("amount").as("days"))
        .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
        .as("days"),
    ])
    .where("timeOff.state", "=", "requested")
    .$if(managed !== "all", (query) =>
      query.where(
        "timeOff.workerId",
        "=",
        sql<string>`any(${managed}::text[])`,
      ),
    )
    .orderBy("timeOff.firstDay")
    .orderBy("workerCopies.name")
    .orderBy("timeOff.id")
    .execute();
  return rows.map(
    ({ workerId, name, role, accountId, accountName, ...row }) => ({
      id: row.id,
      worker: { id: workerId, name, role, accountId, accountName },
      approval: requestStepsOf(row, [{ amount: Number(row.days ?? 0) }]),
    }),
  );
}
