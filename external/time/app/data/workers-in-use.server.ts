import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import type { Type } from "../lib/policies.ts";
import {
  effectivePolicies,
  policyWorkerColumns,
  type PolicyWorker,
} from "./effective-policies.server.ts";

export interface WorkerWithPolicy extends PolicyWorker {
  id: string;
  name: string;
  startDate: string;
  serviceDate: string | null;
  leavingDate: string | null;
  policy: EffectivePolicy;
}

export async function workersWithPolicies(
  db: Kysely<DB>,
  today: string,
  {
    includingLeft = false,
    among,
  }: { includingLeft?: boolean; among?: readonly string[] } = {},
): Promise<{ workers: WorkerWithPolicy[]; types: Type[] }> {
  const [{ types, policyOf }, rows] = await Promise.all([
    effectivePolicies(db),
    db
      .selectFrom("workerCopies")
      .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
      .select((eb) => [
        "workerCopies.id",
        "workerCopies.name",
        ...policyWorkerColumns(eb),
      ])
      .where("workerCopies.archived", "=", false)
      .$if(among !== undefined, (qb) =>
        qb.where(
          "workerCopies.id",
          "=",
          sql<string>`any(${[...among!]}::text[])`,
        ),
      )
      .$if(!includingLeft, (qb) =>
        qb.where((eb) =>
          eb.or([
            eb("workerCopies.leavingDate", "is", null),
            eb("workerCopies.leavingDate", ">=", today),
          ]),
        ),
      )
      .orderBy("workerCopies.id")
      .execute(),
  ]);
  return {
    workers: rows.map((row) => ({ ...row, policy: policyOf(row) })),
    types,
  };
}
