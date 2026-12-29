// Files' six read-only Copies (ADRs 0043, 0117): Worker's Workers, Account's
// Accounts, and Entities' Legal Entities, Pay groups, Payroll providers and
// Operations teams. They say who is Connected to a Legal Entity and what
// each side is called; who may open what is always asked of FGA. The emails
// on them are kept only to clear those people's cached lists.
// `receive` (`receive.server.ts`) hands them their Events.
import {
  type AccountAnnouncedEvent,
  accountAnnouncedDetailType,
  type AccountEvent,
  isLegalEntityEvent,
  isOperationsTeamEvent,
  isPayGroupEvent,
  isPayrollProviderEvent,
  operationsTeamAnnouncedDetailType,
  payrollProviderAnnouncedDetailType,
  type WorkerAnnouncedEvent,
  workerAnnouncedDetailType,
  type WorkerEvent,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import type { Insertable, Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { clearCachedLists, emailKeysOf } from "./cached-lists.server.ts";

/** What every Copied record carries: its id, Archived or not, and `version`. */
interface CopiedRecord {
  id: string;
  archived: boolean;
  version: number;
}

/** `record`'s, for its Copy's row. */
const copied = ({ id, archived, version }: CopiedRecord): CopiedRecord => ({
  id,
  archived,
  version,
});

/** The Copies that keep people's emails, and how each row's are read. */
const peopleOf = {
  workerCopies: (trx, id) =>
    trx
      .selectFrom("workerCopies")
      .select("email")
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst()
      .then((held) => emailKeysOf(held?.email)),
  accountCopies: (trx, id) =>
    trx
      .selectFrom("accountCopies")
      .select(["ownerEmail", "memberEmails"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst()
      .then((held) => emailKeysOf(held?.ownerEmail, held?.memberEmails)),
  payrollProviderCopies: (trx, id) =>
    trx
      .selectFrom("payrollProviderCopies")
      .select("memberEmails")
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst()
      .then((held) => emailKeysOf(held?.memberEmails)),
  operationsTeamCopies: (trx, id) =>
    trx
      .selectFrom("operationsTeamCopies")
      .select("memberEmails")
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst()
      .then((held) => emailKeysOf(held?.memberEmails)),
} satisfies Record<
  string,
  (trx: Transaction<DB>, id: string) => Promise<string[]>
>;

/**
 * Applies `row` to `table`, a Copy that keeps people's emails, with
 * `applyToCopy`. When that changes it, in the same transaction it clears
 * the cached lists of everyone it held before, everyone it holds now, and
 * `alsoBefore`, those the Event's `before` names, since a Copy that missed
 * an Event never held them. `announced` clears nothing: it says no one
 * changed, and a refill would send everyone back to FGA at once (ADR 0045).
 */
async function applyWithPeople<Table extends keyof typeof peopleOf>(
  db: Kysely<DB>,
  table: Table,
  row: Insertable<DB[Table]> & CopiedRecord,
  { alsoBefore, announced }: { alsoBefore: string[]; announced: boolean },
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const before = await peopleOf[table](trx, row.id);
    if (!(await applyToCopy<DB, Table>(trx, table, row)) || announced) return;
    const after = await peopleOf[table](trx, row.id);
    await clearCachedLists(trx, [...before, ...alsoBefore, ...after]);
  });
}

/**
 * Applies a Worker's Event, of any kind, to `worker_copies`: a higher
 * `version` wins, so a repeat or a late older one changes nothing, and
 * Archived ones stay as rows.
 */
export async function receiveWorker(
  db: Kysely<DB>,
  event: WorkerEvent | WorkerAnnouncedEvent,
): Promise<void> {
  const { worker, before } = event.detail;
  await applyWithPeople(
    db,
    "workerCopies",
    {
      ...copied(worker),
      name: worker.name,
      email: emailKeysOf(worker.email)[0] ?? null,
      country: worker.country,
      accountId: worker.accountId,
      // None from a publisher before Workers had one.
      payGroupId: worker.payGroupId ?? null,
    },
    {
      alsoBefore: emailKeysOf(before?.email),
      announced: event.detailType === workerAnnouncedDetailType,
    },
  );
}

/**
 * Applies an Account's Event to `account_copies`, as `receiveWorker` does a
 * Worker's. An Event that names no members, from before Accounts had them,
 * leaves those held.
 */
export async function receiveAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
): Promise<void> {
  const { account, before } = event.detail;
  await applyWithPeople(
    db,
    "accountCopies",
    {
      ...copied(account),
      name: account.name,
      country: account.country,
      ownerEmail: emailKeysOf(account.ownerEmail)[0] ?? null,
      ...memberEmailsOf(account.members),
    },
    {
      alsoBefore: emailKeysOf(before?.ownerEmail, before?.members),
      announced: event.detailType === accountAnnouncedDetailType,
    },
  );
}

/**
 * Applies an Event about one of Entities' records Files keeps a Copy of, as
 * `receiveWorker` does a Worker's, and ignores any other. What an Event
 * leaves out, from a publisher a deploy behind, is kept as none, an Overseas
 * basis included, but for members, which stay as they were held.
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<void> {
  if (isLegalEntityEvent(event)) {
    const { legalEntity } = event.detail;
    await applyToCopy<DB, "legalEntityCopies">(db, "legalEntityCopies", {
      ...copied(legalEntity),
      legalName: legalEntity.legalName,
      country: legalEntity.country,
      accountId: legalEntity.accountId,
      operationsTeamId: legalEntity.operationsTeamId ?? null,
      payrollProviderId: legalEntity.payrollProviderId ?? null,
    });
  } else if (isPayGroupEvent(event)) {
    const { payGroup } = event.detail;
    await applyToCopy<DB, "payGroupCopies">(db, "payGroupCopies", {
      ...copied(payGroup),
      legalEntityId: payGroup.legalEntityId,
      payrollProviderId: payGroup.payrollProviderId ?? null,
    });
  } else if (isPayrollProviderEvent(event)) {
    const { payrollProvider, before } = event.detail;
    const { overseasBasis } = payrollProvider;
    await applyWithPeople(
      db,
      "payrollProviderCopies",
      {
        ...copied(payrollProvider),
        name: payrollProvider.name,
        kind: payrollProvider.kind,
        country: payrollProvider.country,
        ...memberEmailsOf(payrollProvider.members),
        overseasBasisCountry: overseasBasis?.country ?? null,
        overseasBasisReviewDate: overseasBasis?.reviewDate ?? null,
      },
      {
        alsoBefore: emailKeysOf(before?.members),
        announced: event.detailType === payrollProviderAnnouncedDetailType,
      },
    );
  } else if (isOperationsTeamEvent(event)) {
    const { operationsTeam, before } = event.detail;
    await applyWithPeople(
      db,
      "operationsTeamCopies",
      {
        ...copied(operationsTeam),
        name: operationsTeam.name,
        // Never changes, so one held stays when an Event leaves it out. A
        // team first heard of without one is a Payroll team, by default.
        ...(operationsTeam.kind !== undefined && { kind: operationsTeam.kind }),
        ...memberEmailsOf(operationsTeam.members),
      },
      {
        alsoBefore: emailKeysOf(before?.members),
        announced: event.detailType === operationsTeamAnnouncedDetailType,
      },
    );
  }
}

/** A row's `memberEmails`, or nothing when the Event names no members. */
const memberEmailsOf = (members: readonly { email: string }[] | undefined) =>
  members && { memberEmails: emailKeysOf(members) };
