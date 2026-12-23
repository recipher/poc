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
  isPayGroupEvent,
  isPayrollProviderEvent,
  isSupplementaryCycleEvent,
  toEmailKey,
  type WorkerAnnouncedEvent,
  type WorkerEvent,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Insertable, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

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
 * `supplementary_cycle_copies` or `off_cycle_copies` alike: Archiving an
 * Off-cycle Cancels its Pay run and Restoring it resumes it, both derived,
 * so neither writes a Change. Any other Event from Entities is ignored.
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
  copyOf(isSupplementaryCycleEvent, "supplementaryCycleCopies", ({ detail }) =>
    copyRow(detail.supplementaryCycle, ["payGroupId", "name", "frequency"]),
  ),
  copyOf(isOffCycleEvent, "offCycleCopies", ({ detail }) =>
    copyRow(detail.offCycle, ["payGroupId", "name"]),
  ),
  // A Pay run's effective Operations team and Payroll provider, by name.
  copyOf(isOperationsTeamEvent, "operationsTeamCopies", ({ detail }) =>
    copyRow(detail.operationsTeam, ["name", "country"], ["region"]),
  ),
  copyOf(isPayrollProviderEvent, "payrollProviderCopies", ({ detail }) =>
    copyRow(detail.payrollProvider, ["name", "kind", "country"], ["region"]),
  ),
];
