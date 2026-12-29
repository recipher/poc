// Which Workers a change to a Copy they rest on reaches: the receivers of
// Account's and Entities' Events read them here to Recount them.
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Where Workers are: an Account, a Pay group, or a Legal Entity, meaning
 * its Pay groups, any.
 */
type Placing =
  { accountId: string } | { payGroupId: string } | { legalEntityId: string };

/**
 * The Workers in Time's Copy, Archived or not, with their Country and Region, in the
 * Account, the Pay group or the Legal Entity's Pay groups that `placing`
 * names, read in `trx`.
 */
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

/** The ids of the Workers `workersIn` gives. */
export async function workerIdsIn(
  trx: Transaction<DB>,
  placing: Placing,
): Promise<string[]> {
  return (await workersIn(trx, placing)).map(({ id }) => id);
}
