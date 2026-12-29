import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";

type Placing =
  { accountId: string } | { payGroupId: string } | { legalEntityId: string };

export async function workersIn(trx: Transaction<DB>, placing: Placing) {
  const workers = trx
    .selectFrom("workerCopies")
    .select(["workerCopies.id", "workerCopies.country", "workerCopies.region"]);
  if ("accountId" in placing) {
    return workers
      .where("workerCopies.accountId", "=", placing.accountId)
      .execute();
  }
  if ("payGroupId" in placing) {
    return workers
      .where("workerCopies.payGroupId", "=", placing.payGroupId)
      .execute();
  }
  return workers
    .innerJoin("payGroupCopies", "payGroupCopies.id", "workerCopies.payGroupId")
    .where("payGroupCopies.legalEntityId", "=", placing.legalEntityId)
    .execute();
}

export async function workerIdsIn(
  trx: Transaction<DB>,
  placing: Placing,
): Promise<string[]> {
  return (await workersIn(trx, placing)).map(({ id }) => id);
}
