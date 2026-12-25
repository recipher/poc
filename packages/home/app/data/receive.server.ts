// Home's side of receiving Events (`@poc/events`): applies Worker's,
// Account's, Entities' and Track's to Home's read-only Copies, clears the
// cached lists they change (ADR 0035), then nudges Home's pages (ADR 0016).
// `HomeSubscriber`'s handler (`db/subscriber.ts`) calls it, as `home_app`.
import {
  type AccountAnnouncedEvent,
  type AccountEvent,
  accountMemberEmails,
  accountSource,
  isLegalEntityEvent,
  isPayGroupEvent,
  isPayRunEvent,
  toEmailKey,
  type WorkerAnnouncedEvent,
  type WorkerEvent,
  workerSource,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Nudge } from "@poc/nudge";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { fillCopy } from "./fill-copy.server.ts";

/**
 * Applies an Event to the Copy of its record with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. Every
 * kind applies alike, one announced again (ADR 0045) included, Archived
 * records stay as rows, and it never deletes. An Event about nothing Home
 * copies is ignored: Settings' `Email changed`, Entities' about anything but
 * a Legal Entity or a Pay group, and Track's without the Pay run, from a
 * Track a deploy behind.
 *
 * Only when a Copy changed does it send a Nudge of the record's kind on
 * Home's topic, so a page refetches once its Copy has the change. A failed
 * Nudge is logged and swallowed: retrying the Event would find the Copy up
 * to date.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger,
): Promise<void> {
  const changed = await apply(db, event);
  if (changed) await bestEffort(nudger).nudge("home", changed);
}

/** Applies `event` to its Copy, resolving to the Nudge due if it changed. */
async function apply(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<Nudge | undefined> {
  if (event.source === workerSource) {
    const { id } = event.detail.worker;
    return (await applyWorker(db, event)) ? { kind: "worker", id } : undefined;
  }
  if (event.source === accountSource) {
    const { id } = event.detail.account;
    return (await applyAccount(db, event))
      ? { kind: "account", id }
      : undefined;
  }
  if (isLegalEntityEvent(event)) {
    const { id, legalName, country, accountId, archived, version } =
      event.detail.legalEntity;
    const row = { id, legalName, country, accountId, archived, version };
    return (await applyToCopy(db, "legalEntityCopies", row))
      ? { kind: "legal-entity", id }
      : undefined;
  }
  if (isPayGroupEvent(event)) {
    const { id, name, legalEntityId, archived, version } =
      event.detail.payGroup;
    const row = { id, name, legalEntityId, archived, version };
    return (await applyToCopy(db, "payGroupCopies", row))
      ? { kind: "pay-group", id }
      : undefined;
  }
  if (isPayRunEvent(event) && event.detail.payRun) {
    const { payRun } = event.detail;
    const row = {
      id: payRun.id,
      payGroupId: payRun.payGroupId,
      cycleKind: payRun.cycleKind,
      payDate: payRun.payDate,
      status: payRun.status,
      cycleArchived: payRun.cycleArchived,
      milestones: JSON.stringify(payRun.milestones),
      version: payRun.version,
    };
    return (await applyToCopy(db, "payRunCopies", row))
      ? { kind: "pay-run", id: payRun.id }
      : undefined;
  }
  return undefined;
}

/**
 * Applies a Worker Event to `worker_copies`, filling a row from before the
 * Copy kept more than a status, and resolves to whether it changed.
 *
 * In the same transaction, when the Worker is new, or their email or Account
 * changed, it clears the cached lists of the Worker, by their email before
 * and after, and of the Owner and Account members of their Account before and
 * after. Before is what the Copy held and the Event's own `before`, as either
 * may miss it: an Event may be lost, and a row may lack an email. A Worker
 * announced again only fills the Copy, so clears nobody unless the Copy held
 * something else.
 */
async function applyWorker(
  db: Kysely<DB>,
  event: WorkerEvent | WorkerAnnouncedEvent,
): Promise<boolean> {
  const { worker, before } = event.detail;
  const row = {
    id: worker.id,
    name: worker.name,
    status: worker.status,
    email: worker.email,
    country: worker.country,
    accountId: worker.accountId,
    // None from a publisher before Workers had either.
    payGroupId: worker.payGroupId ?? null,
    startDate: worker.startDate,
    leavingDate: worker.leavingDate ?? null,
    archived: worker.archived,
    version: worker.version,
  };
  return db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("workerCopies")
      .select(["name", "email", "accountId"])
      .where("id", "=", worker.id)
      .forUpdate()
      .executeTakeFirst();
    if (!(await applyToCopy<DB, "workerCopies">(trx, "workerCopies", row)))
      return fillCopy(trx, "workerCopies", row);

    // Only what's known of before: nothing from a row that isn't filled, nor
    // from an Event whose `before` doesn't name it.
    const whole = held?.name == null ? undefined : held;
    const accounts = [whole?.accountId, before?.accountId].filter(
      (id) => id === null || typeof id === "string",
    );
    const emails = keysOf(whole?.email, before?.email);
    const email = toEmailKey(worker.email);
    const changed = held
      ? emails.some((each) => each !== email) ||
        accounts.some((id) => id !== worker.accountId)
      : event.detailType !== "Worker announced";
    if (changed) {
      const parties = await accountEmails(trx, [...accounts, worker.accountId]);
      await clearLists(trx, [email, ...emails, ...parties]);
    }
    return true;
  });
}

/**
 * Applies an Account Event to `account_copies` as `applyWorker` does a
 * Worker's, its Owner and Account members by email, as keys. Its members stay
 * as they were from an Event that carries none, from before Accounts had
 * them.
 *
 * In the same transaction, when the Account is new, or its Owner, members or
 * their Account roles changed, it clears the cached lists of its Owner and
 * members before and after.
 */
async function applyAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
): Promise<boolean> {
  const { account, before } = event.detail;
  const [ownerEmail = null] = keysOf(account.ownerEmail);
  const row = {
    id: account.id,
    name: account.name,
    status: account.status,
    ownerEmail,
    ...(account.members && {
      memberEmails: account.members.map(({ email }) => toEmailKey(email)),
    }),
    archived: account.archived,
    version: account.version,
  };
  return db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("accountCopies")
      .select(["name", "ownerEmail", "memberEmails"])
      .where("id", "=", account.id)
      .forUpdate()
      .executeTakeFirst();
    if (!(await applyToCopy<DB, "accountCopies">(trx, "accountCopies", row)))
      return fillCopy(trx, "accountCopies", row);

    const whole = held?.name == null ? undefined : held;
    const changed = held
      ? // The Event says so itself, a member's new Account roles included.
        before?.ownerEmail !== undefined ||
        before?.members !== undefined ||
        // Or the Copy missed the Event that did.
        (whole !== undefined &&
          (whole.ownerEmail !== ownerEmail ||
            (row.memberEmails !== undefined &&
              !sameEmails(whole.memberEmails, row.memberEmails))))
      : event.detailType !== "Account announced";
    if (changed) {
      await clearLists(trx, [
        ...keysOf(ownerEmail, before?.ownerEmail, whole?.ownerEmail),
        ...accountMemberEmails(event.detail),
        ...(whole?.memberEmails ?? []),
      ]);
    }
    return true;
  });
}

/** The Owners and members, by email as keys, of the Accounts `ids`, null for none. */
async function accountEmails(
  db: Kysely<DB>,
  ids: (string | null)[],
): Promise<string[]> {
  const known = ids.filter((id) => id !== null);
  if (known.length === 0) return [];
  const accounts = await db
    .selectFrom("accountCopies")
    .select(["ownerEmail", "memberEmails"])
    .where("id", "in", known)
    .execute();
  return accounts.flatMap(({ ownerEmail, memberEmails }) => [
    ...keysOf(ownerEmail),
    ...memberEmails,
  ]);
}

/** Clears every cached list of each of `emails`, keys, given once or more. */
async function clearLists(
  db: Kysely<DB>,
  emails: readonly string[],
): Promise<void> {
  await listCache(db).clear([...new Set(emails)]);
}

/** Whether `a` and `b` hold the same emails, in whatever order. */
function sameEmails(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((email) => b.includes(email));
}

/**
 * The keys of those of `emails` that are emails, dropping anything that isn't
 * a string and any blank one: an Event's `before` is untyped.
 */
function keysOf(...emails: readonly unknown[]): string[] {
  return emails.flatMap((email) =>
    typeof email === "string" && email.trim() !== "" ? [toEmailKey(email)] : [],
  );
}
