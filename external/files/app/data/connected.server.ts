// Who is Connected to a Legal Entity (docs/glossary/files.md), worked out
// from Files' Copies, so it may be seconds behind the Apps that keep them:
// whom a new Transfer about it may go to. The send form offers these, and
// Send asks again.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CounterpartyRef, CounterpartyType } from "../lib/transfers.ts";

/** A Counterparty, by its name now. */
export interface Counterparty extends CounterpartyRef {
  name: string;
}

/**
 * The Counterparties Connected to the Legal Entity `legalEntityId`:
 *
 * - each Payroll provider it names, or that runs one of its Pay groups;
 * - its Account, or, for an Internal one, each Account with an EOR worker in
 *   one of its Pay groups;
 * - each Worker in one of its Pay groups.
 *
 * Nothing new passes once either side is Archived, so an Archived one is
 * left out, and an Archived Legal Entity has none.
 */
function connected(db: Kysely<DB>, legalEntityId: string) {
  const typed = (type: CounterpartyType) => type;
  return db
    .selectFrom("payrollProviderCopies as provider")
    .innerJoin("legalEntityCopies as entity", (join) =>
      join
        .on("entity.id", "=", legalEntityId)
        .on("entity.archived", "=", false),
    )
    .select((eb) => [
      eb.val(typed("payroll_provider")).as("type"),
      "provider.id",
      "provider.name",
    ])
    .where("provider.archived", "=", false)
    .where((eb) =>
      eb.or([
        eb("provider.id", "=", eb.ref("entity.payrollProviderId")),
        eb.exists(
          eb
            .selectFrom("payGroupCopies as group")
            .select("group.id")
            .where("group.archived", "=", false)
            .whereRef("group.legalEntityId", "=", "entity.id")
            .whereRef("group.payrollProviderId", "=", "provider.id"),
        ),
      ]),
    )
    .unionAll(
      db
        .selectFrom("accountCopies as account")
        .innerJoin("legalEntityCopies as entity", (join) =>
          join
            .on("entity.id", "=", legalEntityId)
            .on("entity.archived", "=", false),
        )
        .select((eb) => [
          eb.val(typed("account")).as("type"),
          "account.id",
          "account.name",
        ])
        .where("account.archived", "=", false)
        .where((eb) =>
          eb.or([
            eb("account.id", "=", eb.ref("entity.accountId")),
            eb.and([
              eb("entity.accountId", "is", null),
              eb.exists(
                eb
                  .selectFrom("workerCopies as worker")
                  .innerJoin(
                    "payGroupCopies as group",
                    "group.id",
                    "worker.payGroupId",
                  )
                  .select("worker.id")
                  .where("worker.archived", "=", false)
                  .whereRef("group.legalEntityId", "=", "entity.id")
                  .whereRef("worker.accountId", "=", "account.id"),
              ),
            ]),
          ]),
        ),
    )
    .unionAll(
      db
        .selectFrom("workerCopies as worker")
        .innerJoin("payGroupCopies as group", "group.id", "worker.payGroupId")
        .innerJoin("legalEntityCopies as entity", (join) =>
          join
            .onRef("entity.id", "=", "group.legalEntityId")
            .on("entity.id", "=", legalEntityId)
            .on("entity.archived", "=", false),
        )
        .select((eb) => [
          eb.val(typed("worker")).as("type"),
          "worker.id",
          "worker.name",
        ])
        .where("worker.archived", "=", false),
    );
}

/** Everyone Connected to the Legal Entity `legalEntityId`, by name. */
export function connectedTo(
  db: Kysely<DB>,
  legalEntityId: string,
): Promise<Counterparty[]> {
  return db
    .selectFrom(connected(db, legalEntityId).as("connected"))
    .selectAll()
    .orderBy("name")
    .orderBy("id")
    .execute();
}

/** Whether `counterparty` is Connected to the Legal Entity `legalEntityId`. */
export async function isConnected(
  db: Kysely<DB>,
  legalEntityId: string,
  counterparty: CounterpartyRef,
): Promise<boolean> {
  const found = await db
    .selectFrom(connected(db, legalEntityId).as("connected"))
    .select("id")
    .where("type", "=", counterparty.type)
    .where("id", "=", counterparty.id)
    .executeTakeFirst();
  return found !== undefined;
}
