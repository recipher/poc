import {
  contains,
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  SYSTEM,
  type Author,
  authorOf,
  type Result,
} from "@poc/db";
import {
  accountDetailTypes,
  emailChangeReason,
  accountSource,
  type AccountEvent,
  type AccountRecord,
  type EmailChangedDetail,
  type EventKind,
  noteDetailTypes,
} from "@poc/events";
import {
  ownerEmailSave,
  writeAndAnnounce,
  type Announced,
  type Publisher,
} from "@poc/events/server";
import type { Asker, Viewable } from "@poc/fga";
import {
  drainTuplesAfterWrite,
  listCache,
  type TupleWriter,
} from "@poc/fga/server";
import {
  readHistory,
  type ChangeKind,
  type ChangesPage,
  type NewChange,
} from "@poc/history";
import { sql, type Kysely, type Selectable, type Transaction } from "kysely";
import { createContext } from "react-router";

import type {
  Accounts,
  DB,
  LegalEntityCopies,
  Notes,
  WorkerCopies,
} from "../../db/types.ts";
import type { AccountInput, NoteInput } from "./account-input.server.ts";
import { accountTuples } from "./account-tuples.server.ts";

/** An Account as the pages show one: no audit columns. */
export type Account = Pick<
  Selectable<Accounts>,
  | "id"
  | "name"
  | "country"
  | "region"
  | "plan"
  | "status"
  | "ownerEmail"
  | "customerSince"
  | "seats"
  | "archived"
>;

/** A page of Account's list. */
export interface AccountsPage {
  /** At most a page's size of Accounts, by name and then id. */
  accounts: Account[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * A Worker as an Account's Workers tab shows one, from Account's Copy of
 * Workers. Worker decides its values, so `status` and `country` are plain
 * text.
 */
export type AccountWorker = Pick<
  Selectable<WorkerCopies>,
  "id" | "name" | "role" | "status" | "country"
>;

/**
 * A Legal Entity as an Account's Legal Entities tab shows one, from
 * Account's Copy of Legal Entities. Entities decides its values, so
 * `country` is plain text.
 */
export type AccountLegalEntity = Pick<
  Selectable<LegalEntityCopies>,
  "id" | "legalName" | "country" | "registrationNumber" | "archived"
>;

/** A page of an Account's Legal Entities tab. */
export interface AccountLegalEntitiesPage {
  /**
   * At most `pageSize` of the Account's Legal Entities: those in use by
   * legal name, then the Archived by legal name, each then by id.
   */
  legalEntities: AccountLegalEntity[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages they fill: at least 1, even when there are none. */
  pages: number;
}

/** A page of an Account's Workers tab. */
export interface AccountWorkersPage {
  /** At most `pageSize` of the Account's Workers, by name and then id. */
  workers: AccountWorker[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the Workers fill: at least 1, even when there are none. */
  pages: number;
}

/**
 * A Note about an Account: its text, its Author as they were when they
 * wrote it, and when that was.
 */
export type AccountNote = Pick<Selectable<Notes>, "id" | "text" | "at"> & {
  by: Author;
};

/** A page of an Account's Notes, in the paging shape of its Changes. */
export interface AccountNotesPage {
  /** At most a page's size of Notes, newest first. */
  notes: AccountNote[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the Notes fill: at least 1, even when there are none. */
  pages: number;
}

/** What Account's loaders read and its actions write, for one request's User. */
export interface AccountData {
  /**
   * The Accounts `asker`'s User may see (ADR 0035): `"all"` for an
   * Administrator, or else the ids FGA lists for `can_view` on `account`,
   * through Account's list cache. Throws `FgaUnavailable` when FGA doesn't
   * answer and nothing is cached.
   */
  viewableAccounts(asker: Asker): Promise<Viewable>;
  /**
   * Page `page` (1 by default) of the `visible` Accounts (all, or those with
   * the ids) whose name or Owner email contains `query`, ignoring case, by
   * name and then id, `size` (`pageSize` by default) to a page. Everyone
   * visible for a blank query. Leaves Archived Accounts out, or, with
   * `archived`, lists only them. A page past the end is the last.
   */
  searchAccounts(
    query: string,
    options: {
      visible: Viewable;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<AccountsPage>;
  /** The Account with `id`, or `undefined` if there's none. */
  findAccount(id: string | undefined): Promise<Account | undefined>;
  /**
   * Page `page` (1 by default) of the Workers who work for the Account with
   * `accountId`, by name and then id, `pageSize` to a page, from Account's
   * Copy of Workers. Leaves Archived Workers out. A page past the end is the
   * last.
   */
  listAccountWorkers(
    accountId: string,
    options?: { page?: number },
  ): Promise<AccountWorkersPage>;
  /**
   * Page `page` (1 by default) of the Legal Entities that belong to the
   * Account with `accountId`, `pageSize` to a page, from Account's Copy of
   * Legal Entities: those in use by legal name, then the Archived ones. A
   * page past the end is the last.
   */
  listAccountLegalEntities(
    accountId: string,
    options?: { page?: number },
  ): Promise<AccountLegalEntitiesPage>;
  /** Adds an Account with a new id, by the User. */
  addAccount(input: AccountInput): Promise<Result<Account>>;
  /**
   * Replaces every field of the Account with `id`, by the User. An edit that
   * changes nothing writes nothing, leaving its last change as it was. An
   * Archived Account is read-only.
   *
   * With `samePerson` (ADR 0042), the Owner email stays as it was, and if
   * `input`'s, trimmed and lowercased, differs, the same transaction adds
   * `Email change requested` from it, by the User, to the outbox, for
   * Settings to start an Email change for the Owner. Asking is no Change:
   * if only the email differs, the Account and its History stay as they
   * were.
   */
  editAccount(
    id: string,
    input: AccountInput,
    options?: { samePerson?: boolean },
  ): Promise<Result<Account, "notFound" | "archived">>;
  /**
   * Archives the Account with `id`, by the User: it leaves the list but still
   * opens by its id. Archiving an Archived Account writes nothing.
   */
  archiveAccount(id: string): Promise<Result<Account, "notFound">>;
  /**
   * Restores the Archived Account with `id` to the list, by the User.
   * Restoring an Account that isn't Archived writes nothing.
   */
  restoreAccount(id: string): Promise<Result<Account, "notFound">>;
  /**
   * Page `page` (1 by default) of the History of the Account with `id`,
   * newest first, `size` (`pageSize` by default) to a page. A page past the
   * end is the last. Archived Accounts keep theirs.
   */
  listChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<ChangesPage>;
  /**
   * Page `page` (1 by default) of the Notes on the Account with `id`, newest
   * first, `size` (`pageSize` by default) to a page. A page past the end is
   * the last. Archived Accounts keep theirs.
   */
  listNotes(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<AccountNotesPage>;
  /**
   * Adds a Note to the Account with `id`, by the User as its Author. Not a
   * Change: it writes no History, and leaves the Account's `version`,
   * `updatedAt` and `updatedBy` as they were. An Archived Account takes no
   * Notes.
   */
  addNote(
    id: string,
    input: NoteInput,
  ): Promise<Result<AccountNote, "notFound" | "archived">>;
}

const columns = [
  "id",
  "name",
  "country",
  "region",
  "plan",
  "status",
  "ownerEmail",
  "customerSince",
  "seats",
  "archived",
] as const;

/**
 * The columns a write returns, for its Event: every column but `created_*`.
 */
export const writtenColumns = [
  ...columns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** The row a write returns. */
type WrittenAccount = Pick<
  Selectable<Accounts>,
  (typeof writtenColumns)[number]
>;

/**
 * Account's data, read and written as `user`, whom writes record as their
 * Author (`authorOf`).
 *
 * A write that changes something bumps the Account's `version`, and adds its
 * Change to the History and its Event, carrying the Change's `before`, to
 * the outbox in its own transaction, then, once that commits,
 * drains the outbox to `publisher` (`writeAndAnnounce`). A failed or slow
 * drain is logged and leaves the Event for the sweep: the write still
 * succeeds.
 *
 * A write that changes an Account's Owner also leaves a row in the tuple
 * outbox, through its trigger, which the write then drains to `writer`
 * (ADR 0034), likewise logging a failure and succeeding. It drains the
 * tuples before the Event, so a receiver that clears its cached lists on
 * hearing it (Worker's) asks FGA once FGA has the new Owner.
 */
export function createAccountData(
  db: Kysely<DB>,
  user: Author,
  publisher: Publisher,
  writer: TupleWriter,
): AccountData {
  const author = authorOf(user);

  /** Runs `write` in one transaction, announcing what it changed. */
  const announcing = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) => writeAndAnnounce(db, publisher, write);

  /**
   * `announcing`, draining the tuple outbox before publishing, for a write
   * that may change an Account's Owner.
   */
  const announcingTuples = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) =>
    writeAndAnnounce(db, publisher, write, {
      beforePublishing: () => drainTuplesAfterWrite(db, writer, accountTuples),
    });

  return {
    async viewableAccounts(asker) {
      return asker.listViewable("account", listCache(db));
    },

    async searchAccounts(
      query,
      { visible, archived = false, page = 1, size = pageSize },
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("accounts")
        .$if(visible !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${visible}::text[])`),
        )
        .where("archived", "=", archived)
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("name", "ilike", pattern!),
              eb("ownerEmail", "ilike", pattern!),
            ]),
          ),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const accounts = await matching
        .select(columns)
        .orderBy("name")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { accounts, page: shown, pages };
    },

    async findAccount(id) {
      if (id === undefined) return undefined;
      return db
        .selectFrom("accounts")
        .select(columns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async listAccountWorkers(accountId, { page = 1 } = {}) {
      const working = db
        .selectFrom("workerCopies")
        .where("accountId", "=", accountId)
        .where("archived", "=", false);
      // Counted first, so a page past the end can show the last instead.
      const { count } = await working
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), pageSize);
      const shown = shownPage(page, pages);
      const workers = await working
        .select(["id", "name", "role", "status", "country"])
        .orderBy("name")
        .orderBy("id")
        .limit(pageSize)
        .offset(offsetOf(shown, pageSize))
        .execute();
      return { workers, page: shown, pages };
    },

    async listAccountLegalEntities(accountId, { page = 1 } = {}) {
      const belonging = db
        .selectFrom("legalEntityCopies")
        .where("accountId", "=", accountId);
      // Counted first, so a page past the end can show the last instead.
      const { count } = await belonging
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), pageSize);
      const shown = shownPage(page, pages);
      const legalEntities = await belonging
        .select([
          "id",
          "legalName",
          "country",
          "registrationNumber",
          "archived",
        ])
        // In use first: false sorts before true.
        .orderBy("archived")
        .orderBy("legalName")
        .orderBy("id")
        .limit(pageSize)
        .offset(offsetOf(shown, pageSize))
        .execute();
      return { legalEntities, page: shown, pages };
    },

    async addAccount(input) {
      return announcingTuples(async (trx) => {
        const account = await trx
          .insertInto("accounts")
          .values({
            id: newId(),
            ...input,
            createdBy: author,
            updatedBy: author,
          })
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        return {
          result: { ok: true, value: toAccount(account) },
          announce: announcementBy(author, "added", account),
          change: newChange(author, "added", null, account),
        };
      });
    },

    async editAccount(id, submitted, { samePerson = false } = {}) {
      return announcingTuples(
        async (
          trx,
        ): Promise<Announced<Result<Account, "notFound" | "archived">>> => {
          const current = await trx
            .selectFrom("accounts")
            .select(columns)
            .where("id", "=", id)
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { result: { ok: false, failure: "notFound" } };
          if (current.archived) {
            return { result: { ok: false, failure: "archived" } };
          }
          const { email, requests: alsoAnnounce } = ownerEmailSave({
            record: { kind: "account", id: current.id },
            current: current.ownerEmail,
            submitted: submitted.ownerEmail,
            samePerson,
            by: author,
          });
          const input = { ...submitted, ownerEmail: email };
          if (sameFields(current, input)) {
            return { result: { ok: true, value: current }, alsoAnnounce };
          }

          const account = await trx
            .updateTable("accounts")
            .set({ ...input, ...changeBy(author) })
            .where("id", "=", id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          return {
            result: { ok: true, value: toAccount(account) },
            announce: announcementBy(author, "changed", account),
            change: newChange(author, "edited", current, account),
            alsoAnnounce,
          };
        },
      );
    },

    async archiveAccount(id) {
      return setArchived(id, true);
    },

    async restoreAccount(id) {
      return setArchived(id, false);
    },

    async listChanges(id, { page, size } = {}) {
      return readHistory(db, { record: "account", id, page, size });
    },

    async listNotes(id, { page = 1, size = pageSize } = {}) {
      const notes = db.selectFrom("notes").where("accountId", "=", id);
      // Counted first, so a page past the end can show the last instead.
      const { count } = await notes
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shown = shownPage(page, pages);
      const rows = await notes
        .select(noteColumns)
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { notes: rows.map(toNote), page: shown, pages };
    },

    async addNote(id, { text }) {
      // Its Event joins the outbox in the Note's own transaction, so it goes
      // out only once the Note is in. It's no Change: no History, no bump.
      return announcing(
        async (
          trx,
        ): Promise<Announced<Result<AccountNote, "notFound" | "archived">>> => {
          // Shared, so an Archive waits for the Note, and the Note for it.
          const account = await trx
            .selectFrom("accounts")
            .select("archived")
            .where("id", "=", id)
            .forShare()
            .executeTakeFirst();
          if (!account) return { result: { ok: false, failure: "notFound" } };
          if (account.archived) {
            return { result: { ok: false, failure: "archived" } };
          }
          const note = await trx
            .insertInto("notes")
            .values({ id: newId(), accountId: id, text, author })
            .returning(noteColumns)
            .executeTakeFirstOrThrow();
          return {
            result: { ok: true, value: toNote(note) },
            announce: {
              source: accountSource,
              detailType: noteDetailTypes.accountNoteAdded,
              detail: { id: note.id, by: author, account: id },
            },
          };
        },
      );
    },
  };

  /** Archives or restores the Account with `id`, writing only a change. */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<Account, "notFound">> {
    return announcing(
      async (trx): Promise<Announced<Result<Account, "notFound">>> => {
        const current = await trx
          .selectFrom("accounts")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: { ok: false, failure: "notFound" } };
        if (current.archived === archived) {
          return { result: { ok: true, value: current } };
        }

        const account = await trx
          .updateTable("accounts")
          .set({ archived, ...changeBy(author) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        const kind = archived ? "archived" : "restored";
        return {
          result: { ok: true, value: toAccount(account) },
          announce: announcementBy(author, kind, account),
          change: newChange(author, kind, current, account),
        };
      },
    );
  }
}

/**
 * Moves every Account whose Owner email, trimmed and lowercased, is `from`
 * to `to`, for Settings' `Email changed` (ADR 0031). Each move is Account's
 * normal write, by System: in its own transaction it bumps the Account's
 * `version`, adds an `edited` Change by System, its `reason` the Email
 * change, to the History, and `Account changed` to the outbox, then drains
 * it to `publisher`. Archived Accounts move too, and stay Archived.
 *
 * An Account no longer owned by `from` when its turn comes is left alone,
 * so a duplicate or stale Event changes nothing. Owner emails needn't be
 * unique, so the new email already owning Accounts is no clash.
 *
 * Each move drains the tuple outbox its trigger filled to `writer` (ADR
 * 0034) before publishing its Event, logging a failure.
 */
export async function moveOwnerEmail(
  db: Kysely<DB>,
  publisher: Publisher,
  writer: TupleWriter,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
): Promise<void> {
  if (from === to) return;
  const owned = await db
    .selectFrom("accounts")
    .select("id")
    .where(sql<string>`lower(trim(owner_email))`, "=", from)
    .orderBy("id")
    .execute();
  for (const { id } of owned) {
    await writeAndAnnounce(
      db,
      publisher,
      async (trx): Promise<Announced<void>> => {
        const current = await trx
          .selectFrom("accounts")
          .select(columns)
          .where("id", "=", id)
          .where(sql<string>`lower(trim(owner_email))`, "=", from)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: undefined };
        const account = await trx
          .updateTable("accounts")
          .set({ ownerEmail: to, ...changeBy(SYSTEM) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        return {
          result: undefined,
          announce: announcementBy(SYSTEM, "changed", account),
          change: {
            ...newChange(SYSTEM, "edited", current, account),
            reason: emailChangeReason,
          },
        };
      },
      {
        beforePublishing: () =>
          drainTuplesAfterWrite(db, writer, accountTuples),
      },
    );
  }
}

/** The columns a Note is read with. */
const noteColumns = ["id", "text", "author", "at"] as const;

/** A Note as the pages show it, from its row. */
function toNote({
  author,
  ...note
}: Pick<Selectable<Notes>, (typeof noteColumns)[number]>): AccountNote {
  return { ...note, by: authorOf(author) };
}

/** What every real change by `author` sets besides its fields. */
function changeBy(author: Author) {
  return {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };
}

/**
 * The Event of `kind` by `author` announcing `account`, as the write left
 * it.
 */
function announcementBy(
  author: Author,
  kind: EventKind,
  account: WrittenAccount,
): AccountEvent {
  return {
    source: accountSource,
    detailType: accountDetailTypes[kind],
    detail: { id: newId(), by: author, account: toAccountRecord(account) },
  };
}

/**
 * The Change of `kind` to `account` by `author`, for `writeAndAnnounce` to
 * add to its History: `before` is the Account as it was, `null` for one
 * just added.
 */
function newChange(
  author: Author,
  kind: ChangeKind,
  before: Account | null,
  account: WrittenAccount,
): NewChange {
  return { record: "account", kind, by: author, before, after: account };
}

/** An Account as a page shows it, from the row a write returned. */
function toAccount(account: WrittenAccount): Account {
  return Object.fromEntries(
    columns.map((column) => [column, account[column]]),
  ) as Account;
}

/** An Account as its Events carry it. */
export function toAccountRecord({
  updatedAt,
  ...account
}: WrittenAccount): AccountRecord {
  return { ...account, updatedAt: updatedAt.toISOString() };
}

/** Whether `input` would leave every field of `account` as it is. */
function sameFields(account: Account, input: AccountInput) {
  return (Object.keys(input) as (keyof AccountInput)[]).every(
    (field) => account[field] === input[field],
  );
}

/**
 * The request's `AccountData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const accountDataContext = createContext<AccountData>();
