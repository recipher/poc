// Track's read-only Copies (ADR 0043): of Account's Accounts, of Worker's
// Workers, whose EOR workers let their Accounts see a Pay group, and of
// Entities' Legal Entities, Pay groups, Supplementary cycles and
// Off-cycles, which name a Pay run, say whom it belongs to and whether
// its parents are Archived, and Operations teams and Payroll providers,
// which name its effective team and provider. `receive` (`receive.server.ts`) hands them their
// Events.
import {
  type AccountAnnouncedEvent,
  accountAnnouncedDetailType,
  type AccountEvent,
  accountMemberEmails,
  isLegalEntityEvent,
  isOffCycleEvent,
  isOperationsTeamEvent,
  operationsTeamMemberEmails,
  isPayGroupEvent,
  isPayrollProviderEvent,
  isSupplementaryCycleEvent,
  toEmailKey,
  type WorkerAnnouncedEvent,
  type WorkerEvent,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Insertable, Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { bumpPayRun, lockCycle } from "./pay-run-snapshot.server.ts";
import { announcePayRunChanged } from "./track-events.server.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a
 * higher `version` wins, so a repeat or an older version arriving late
 * changes nothing. Every kind, `announced` included (ADR 0045), applies
 * alike; Archived Accounts stay as rows, and it never deletes. It keeps the
 * Account's Owner and Account members by email, as keys, and its members as
 * they were from an Event that carries none, from before Accounts had them.
 *
 * When the Copy changes, in the same transaction, it clears the cached Pay
 * runs lists (ADRs 0035, 0062) of the Account's Owner and members before,
 * read from the Copy before applying and from the Event's `before`, and
 * after, from the Event: an Owner or member change moves the Account's Pay
 * runs from one list to another. `Account announced` clears nothing: it
 * changes no record, only fills the Copy.
 */
export async function receiveAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
): Promise<void> {
  const { account, before } = event.detail;
  await db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("accountCopies")
      .select(["ownerEmail", "memberEmails"])
      .where("id", "=", account.id)
      .forUpdate()
      .executeTakeFirst();
    const applied = await applyToCopy<DB, "accountCopies">(
      trx,
      "accountCopies",
      {
        id: account.id,
        name: account.name,
        // None from a publisher before Accounts had an Owner email.
        ownerEmail: keysOfEmails(account.ownerEmail)[0] ?? null,
        ...(account.members && {
          memberEmails: account.members.map(({ email }) => toEmailKey(email)),
        }),
        archived: account.archived,
        version: account.version,
      },
    );
    if (!applied || event.detailType === accountAnnouncedDetailType) return;
    await listCache<DB>(trx).clear([
      ...new Set([
        ...keysOfEmails(held?.ownerEmail, ...(held?.memberEmails ?? [])),
        ...keysOfEmails(account.ownerEmail, before?.ownerEmail),
        ...accountMemberEmails(event.detail),
      ]),
    ]);
  });
}

/**
 * The keys of those of `emails` that are emails, dropping anything that
 * isn't a string and any blank one: an Owner's email after an Event and in
 * its untyped `before`, which may not hold one.
 */
function keysOfEmails(...emails: readonly unknown[]): string[] {
  return emails.flatMap((email) =>
    typeof email === "string" && email.trim() !== "" ? [toEmailKey(email)] : [],
  );
}

/** What every Copied record carries: its id, Archived or not, and `version`. */
interface CopiedRecord {
  id: string;
  archived: boolean;
  version: number;
}

/**
 * A Copy's row of `record`: its `id`, `archived` and `version`, with its
 * `fields` as they are and its `optional` ones as none where the Event
 * doesn't carry them, from a publisher a deploy behind.
 */
function copyRow<
  Held extends CopiedRecord,
  Field extends keyof Held,
  Optional extends keyof Held = never,
>(
  record: Held,
  fields: readonly Field[],
  optional: readonly Optional[] = [],
): CopyRow<Held, Field, Optional> {
  const row: { [key: PropertyKey]: unknown } = {
    id: record.id,
    archived: record.archived,
    version: record.version,
  };
  for (const field of fields) row[field] = record[field];
  for (const field of optional) row[field] = record[field] ?? null;
  return row as CopyRow<Held, Field, Optional>;
}

type CopyRow<
  Held extends CopiedRecord,
  Field extends keyof Held,
  Optional extends keyof Held,
> = Pick<Held, Field | keyof CopiedRecord> & {
  [Key in Optional]: Exclude<Held[Key], undefined> | null;
};

/**
 * Applies a Worker Event, `Worker added`, `changed`, `archived`,
 * `restored` and `announced` alike, to `worker_copies` with `applyToCopy`,
 * by `version` as Accounts are: only whom they work for and where they're
 * paid, whether they're Archived, so whose Accounts see an Internal Legal
 * Entity's Pay group as their Employer of record (ADR 0064). Visibility
 * reads it live, so it clears no cached list.
 */
export async function receiveWorker(
  db: Kysely<DB>,
  event: WorkerEvent | WorkerAnnouncedEvent,
): Promise<void> {
  await applyToCopy<DB, "workerCopies">(
    db,
    "workerCopies",
    // No Pay group from a publisher before Workers had one.
    copyRow(event.detail.worker, ["accountId"], ["payGroupId"]),
  );
}

/**
 * Applies a Legal Entity Event to `legal_entity_copies`, a Pay group
 * Event to `pay_group_copies`, an Operations team Event to
 * `operations_team_copies`, or a Payroll provider Event to
 * `payroll_provider_copies`, with `applyToCopy`, as `receiveAccount`
 * applies Account's: Internal Legal Entities are kept with no Account, and
 * an Operations team, Payroll provider or frequency the Event doesn't
 * carry, from a publisher a deploy behind, is kept as none. A
 * Supplementary cycle's or Off-cycle's Event applies to
 * `supplementary_cycle_copies` or `off_cycle_copies` alike. Archiving or
 * Restoring either shows on its Pay runs, and Cancels or resumes an
 * Off-cycle's, all derived, so neither writes a Change, but each announces
 * them (`applyCycle`). Any other Event from Entities is ignored.
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<void> {
  for (const copy of entitiesCopies) {
    const applying = copy(db, event);
    if (applying) return applying;
  }
}

/** Applies `event` to its Copy, if it's this Copy's, else returns nothing. */
type Copy = (db: Kysely<DB>, event: ReceivedEvent) => Promise<void> | undefined;

/** The Copy `table` of the Events `is` tells apart, each its `row`. */
function copyOf<Event extends ReceivedEvent, Table extends keyof DB & string>(
  is: (event: ReceivedEvent) => event is Event,
  table: Table,
  row: (event: Event) => Insertable<DB[Table]> & CopiedRecord,
): Copy {
  return (db, event) =>
    is(event)
      ? applyToCopy<DB, Table>(db, table, row(event)).then(() => undefined)
      : undefined;
}

/** The Copies of the cycles a Pay run can be of, and the column naming each. */
const cycleColumns = {
  supplementaryCycleCopies: "supplementaryCycleId",
  offCycleCopies: "offCycleId",
} as const;

/** As `copyOf`, for a Copy of the cycles a Pay run can be of (`applyCycle`). */
function cycleCopyOf<
  Event extends ReceivedEvent,
  Table extends keyof typeof cycleColumns,
>(
  is: (event: ReceivedEvent) => event is Event,
  table: Table,
  row: (event: Event) => Insertable<DB[Table]> & CopiedRecord,
): Copy {
  return (db, event) =>
    is(event) ? applyCycle(db, table, row(event)) : undefined;
}

/**
 * Applies a Supplementary cycle's or Off-cycle's `row` to its Copy, `table`,
 * and, when that Archives or Restores it, bumps the `version` of each of its
 * Pay runs and announces `Pay run changed`, in the same transaction, so
 * another App's Copies of them move too.
 */
async function applyCycle<Table extends keyof typeof cycleColumns>(
  db: Kysely<DB>,
  table: Table,
  row: Insertable<DB[Table]> & CopiedRecord,
): Promise<void> {
  const cycleColumn: "supplementaryCycleId" | "offCycleId" =
    cycleColumns[table];
  await db.transaction().execute(async (trx) => {
    await lockCycle(trx, row.id);
    const before = await isCycleArchived(trx, table, row.id);
    await applyToCopy<DB, Table>(trx, table, row);
    if ((await isCycleArchived(trx, table, row.id)) === before) return;
    const payRuns = await trx
      .selectFrom("payRuns")
      .select("id")
      .where(cycleColumn, "=", row.id)
      .orderBy("id")
      .execute();
    for (const { id } of payRuns) {
      await bumpPayRun(trx, id);
      await announcePayRunChanged(trx, id);
    }
  });
}

/** Whether `table` holds the cycle `id` as Archived: not while it's missing. */
async function isCycleArchived(
  trx: Transaction<DB>,
  table: keyof typeof cycleColumns,
  id: string,
): Promise<boolean> {
  const cycle = await trx
    .selectFrom(table)
    .select("archived")
    .where("id", "=", id)
    .executeTakeFirst();
  return cycle?.archived ?? false;
}

const applyOperationsTeam = copyOf(
  isOperationsTeamEvent,
  "operationsTeamCopies",
  ({ detail }) =>
    copyRow(detail.operationsTeam, ["name", "country"], ["region"]),
);

/** Clears its members' cached lists too, as an Account team covers Accounts (ADR 0123). */
const operationsTeamCopy: Copy = (db, event) =>
  isOperationsTeamEvent(event)
    ? applyOperationsTeam(db, event)?.then(() =>
        listCache(db).clear(operationsTeamMemberEmails(event)),
      )
    : undefined;

/** Entities' Copies, each with the Events it takes. */
const entitiesCopies: readonly Copy[] = [
  copyOf(isLegalEntityEvent, "legalEntityCopies", ({ detail }) =>
    copyRow(
      detail.legalEntity,
      ["legalName", "country", "accountId"],
      ["operationsTeamId", "payrollProviderId"],
    ),
  ),
  copyOf(isPayGroupEvent, "payGroupCopies", ({ detail }) =>
    copyRow(
      detail.payGroup,
      ["legalEntityId", "name"],
      ["payrollProviderId", "frequency"],
    ),
  ),
  cycleCopyOf(
    isSupplementaryCycleEvent,
    "supplementaryCycleCopies",
    ({ detail }) =>
      copyRow(detail.supplementaryCycle, ["payGroupId", "name", "frequency"]),
  ),
  cycleCopyOf(isOffCycleEvent, "offCycleCopies", ({ detail }) =>
    copyRow(detail.offCycle, ["payGroupId", "name"]),
  ),
  // A Pay run's effective Operations team and Payroll provider, by name.
  operationsTeamCopy,
  copyOf(isPayrollProviderEvent, "payrollProviderCopies", ({ detail }) =>
    copyRow(detail.payrollProvider, ["name", "kind", "country"], ["region"]),
  ),
];
