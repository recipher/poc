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
  emailChangeReason,
  noteDetailTypes,
  workerDetailTypes,
  workerSource,
  type EmailChangedDetail,
  type EventKind,
  type WorkerEvent,
  type WorkerRecord,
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
import {
  sql,
  type ExpressionBuilder,
  type Kysely,
  type QueryCreator,
  type Selectable,
  type Transaction,
} from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import { createContext } from "react-router";

import type {
  AccountCopies,
  DB,
  LegalEntityCopies,
  Notes,
  PayGroupCopies,
  Workers,
} from "../../db/types.ts";
import type { WorkerStatus } from "../../db/values.ts";
import type { NoteInput, WorkerInput } from "./worker-input.server.ts";
import {
  fitsWorker,
  mismatches,
  whyMisassigned,
  type MisassignedReason,
  type Misfit,
  type PayGroupChoice,
  type WorkerPlace,
} from "../lib/pay-groups.ts";
import { datesOutOfOrder, type DatesOutOfOrder } from "../lib/worker-checks.ts";
import { payGroupViewableBy } from "./legal-entities-viewable.server.ts";
import { workerTuples } from "./worker-tuples.server.ts";

/** A Worker as the pages show one: no audit columns. */
export type Worker = Pick<
  Selectable<Workers>,
  | "id"
  | "name"
  | "role"
  | "status"
  | "location"
  | "country"
  | "region"
  | "email"
  | "startDate"
  | "serviceDate"
  | "leavingDate"
  | "accountId"
  | "payGroupId"
  | "archived"
>;

/**
 * The Account a Worker works for, as Worker's Copy of Accounts knows it.
 */
export type WorkerAccount = Pick<
  Selectable<AccountCopies>,
  "id" | "name" | "country" | "archived"
>;

/**
 * A Worker as its pages show one: with its Account, or `null` if it has
 * none or the Copy doesn't know its `accountId`.
 */
export type WorkerWithAccount = Worker & { account: WorkerAccount | null };

/**
 * The Legal Entity a Pay group belongs to, as Worker's Copy knows it: an
 * Internal one has no `accountId`.
 */
export type PayGroupLegalEntity = Pick<
  Selectable<LegalEntityCopies>,
  "id" | "legalName" | "country" | "accountId" | "archived"
>;

/**
 * A Worker's Pay group, as Worker's Copy knows it, with its Legal Entity,
 * or `null` for one the Copy doesn't know yet.
 */
export type WorkerPayGroup = Pick<
  Selectable<PayGroupCopies>,
  "id" | "name" | "legalEntityId" | "archived"
> & { legalEntity: PayGroupLegalEntity | null };

/**
 * One Worker as its page shows it: with its Account, and its Pay group, or
 * `null` if it has none or the Copy doesn't know its `payGroupId`.
 */
export type FoundWorker = WorkerWithAccount & {
  payGroup: WorkerPayGroup | null;
  /**
   * Why the Worker is Misassigned (`whyMisassigned`), worked out from the
   * Copies as it's read: none if they aren't.
   */
  misassigned: MisassignedReason[];
  /**
   * The Internal Legal Entity that employs the Worker as an EOR worker
   * (`employerOfRecord`), worked out from the Copies as it's read: `null`
   * if they aren't one.
   */
  employerOfRecord: PayGroupLegalEntity | null;
};

/**
 * One Worker as a User may see it: with what they may do with it, each of
 * the actions asked, by name, whether they may view its Account, and
 * whether they may open its Pay group's Legal Entity in Entities
 * (`payGroupViewableBy`), so each is linked only for them.
 */
export type ViewedWorker<A extends string = never> = FoundWorker & {
  may: Record<A, boolean>;
  accountViewable: boolean;
  payGroupViewable: boolean;
};

/**
 * A page of a Worker's History, with the Accounts its Changes mention, by
 * id, as Worker's Copy knows them now. An Account the Copy doesn't know
 * isn't there.
 */
export interface WorkerChangesPage extends ChangesPage {
  accounts: Record<string, WorkerAccount>;
  /**
   * The Pay groups its Changes mention, by id, with their Legal Entity's
   * legal name, as Worker's Copies know them now. A Pay group the Copy
   * doesn't know isn't there.
   */
  payGroups: Record<string, PayGroupName>;
}

/**
 * A Pay group by name, with its Legal Entity's legal name and the Account
 * it belongs to.
 */
export type PayGroupName = Pick<Selectable<PayGroupCopies>, "id" | "name"> & {
  legalEntityId: string;
  /** Its Legal Entity's, or `null` if the Copy doesn't know it. */
  legalName: string | null;
  /**
   * Its Legal Entity's Account, or `null` for an Internal one or one the
   * Copy doesn't know.
   */
  accountId: string | null;
};

/**
 * A Note about a Worker: its text, its Author as they were when they wrote
 * it, and when that was.
 */
export type WorkerNote = Pick<Selectable<Notes>, "id" | "text" | "at"> & {
  by: Author;
};

/** A page of a Worker's Notes, in the paging shape of its Changes. */
export interface WorkerNotesPage {
  /** At most a page's size of Notes, newest first. */
  notes: WorkerNote[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the Notes fill: at least 1, even when there are none. */
  pages: number;
  /** How many Notes a full page holds. */
  size: number;
  /** How many Notes there are, on every page together. */
  total: number;
}

/** An Account a Worker may be assigned to. */
export type AssignableAccount = Pick<Selectable<AccountCopies>, "id" | "name">;

/** A page of Worker's list. */
export interface WorkersPage {
  /** At most a page's size of Workers, by name and then id. */
  workers: WorkerWithAccount[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
  /** How many Workers the list holds, on every page together. */
  total: number;
}

/** What narrows a search of the Workers a User may see. */
export interface WorkerFilters {
  /** Only the Workers of the Account with this id, or `null` for the Unallocated. */
  account?: string | null;
  /** Only the Workers in this Country, by its two-letter code. */
  country?: Worker["country"];
  status?: WorkerStatus;
  /** Only the EOR workers. */
  eor?: boolean;
  /** Only the Archived Workers, in place of those in use. */
  archived?: boolean;
  page?: number;
  size?: number;
}

/** What `searchWorkers` searches among, and how it's narrowed and paged. */
export interface WorkerSearch extends WorkerFilters {
  /** The Workers searched: all, or those with the ids. */
  visible: Viewable;
  /** Only the Misassigned Workers. */
  misassigned?: boolean;
  /**
   * Only the Workers of the Accounts with these ids, so never the
   * Unallocated: left out, or `"all"`, the Workers of any Account or none.
   */
  accounts?: Viewable;
}

/**
 * What a search of Workers covers: `"all"` Workers, only those `"visible"`
 * to the User, every Worker of the `"account"` it was filtered by, or,
 * counted by Account, every Worker of only the `"accounts"` whose Workers
 * the User may all view.
 */
export interface Covered {
  covers: "all" | "visible" | "account" | "accounts";
}

/** A page of the Workers a User searched, and what it covers. */
export type CoveredWorkersPage = WorkersPage & Covered;

/** The column each thing Workers are counted by groups. */
const countColumns = {
  country: "country",
  status: "status",
  account: "accountId",
} as const;

/** What Workers may be counted by. */
export type WorkerCountBy = keyof typeof countColumns;

/** What Workers may be counted by, as a Tool's input lists them. */
export const workerCountBys = Object.keys(countColumns) as [
  WorkerCountBy,
  ...WorkerCountBy[],
];

/** How many Workers share one Country, status or Account. */
export interface WorkerCount {
  /**
   * What they share: the Country's code, the status, or the Account's id,
   * `null` for the Unallocated.
   */
  value: string | null;
  /**
   * Counting by Account, the Account as Worker's Copy knows it: `null` for
   * the Unallocated, or if the Copy doesn't know it.
   */
  account: Pick<WorkerAccount, "id" | "name"> | null;
  count: number;
}

/** A page of the counts of the Workers a User searched. */
export interface WorkerCountsPage {
  /** At most a page's size of counts, largest first and then by value. */
  counts: WorkerCount[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the counts fill: at least 1, even when there are none. */
  pages: number;
  /** How many Workers were counted, on every page together. */
  total: number;
  /** How many counts there are, on every page together. */
  countsTotal: number;
}

/** What Worker's loaders read and its actions write, for one request's User. */
export interface WorkerData {
  /**
   * The Workers `asker`'s User may see (ADR 0035): `"all"` for an
   * Administrator, or else the ids FGA lists for `can_view` on `worker`,
   * through Worker's list cache. Throws `FgaUnavailable` when FGA doesn't
   * answer and nothing is cached.
   */
  viewableWorkers(asker: Asker): Promise<Viewable>;
  /**
   * Page `page` (1 by default) of the `visible` Workers (all, or those with
   * the ids) whose name or role contains `query`, ignoring case, by name and
   * then id, `size` (`pageSize` by default) to a page. Everyone visible for
   * a blank query. Leaves Archived Workers out, or, with `archived`, lists
   * only them. With `misassigned`, lists only the Misassigned ones
   * (`whyMisassigned`), and with `eor`, only the EOR workers
   * (`employerOfRecord`), both together if both are asked for. With
   * `account`, lists only the Workers of the Account with that id, or, for
   * `null`, only the Unallocated; with `country`, only those in that
   * Country; with `status`, only those with it. A page past the end is the
   * last.
   */
  searchWorkers(query: string, options: WorkerSearch): Promise<WorkersPage>;
  /**
   * `searchWorkers` among the Workers `asker`'s User may see
   * (`viewableWorkers`), saying what the page `covers`: `"all"` Workers, or
   * only the `"visible"` ones.
   *
   * A count never passes for an Account's when it isn't: filtering by an
   * Account's id needs `can_view_workers` on that Account, the check
   * Account's Workers tab makes (ADR 0062). Without it the search fails
   * with `accountWorkersHidden`, whether the Account exists or not, and
   * with it the page covers the `"account"`. Throws `FgaUnavailable` when
   * FGA doesn't answer.
   */
  searchWorkersAs(
    asker: Asker,
    query: string,
    filters?: WorkerFilters,
  ): Promise<Result<CoveredWorkersPage, "accountWorkersHidden">>;
  /**
   * How many of the Workers `searchWorkers` would list for `query` and
   * `options` share each Country, status or Account, as `by` says: page
   * `page` of the counts, `size` to a page, largest first.
   */
  countWorkers(
    query: string,
    by: WorkerCountBy,
    options: WorkerSearch,
  ): Promise<WorkerCountsPage>;
  /**
   * `countWorkers` among the Workers `asker`'s User may see, by
   * `searchWorkersAs`' rule for an Account and saying what the counts
   * cover as it does.
   *
   * By Account, a count never passes for an Account's when it isn't: for
   * anyone who doesn't see every Worker, only the Accounts they hold
   * `can_view_workers` on are counted, through Worker's list cache. The
   * Workers they see of any other Account, and the Unallocated, are left
   * out of the counts and of `total`, and the counts cover the
   * `"accounts"`.
   */
  countWorkersAs(
    asker: Asker,
    query: string,
    by: WorkerCountBy,
    filters?: WorkerFilters,
  ): Promise<Result<WorkerCountsPage & Covered, "accountWorkersHidden">>;
  /**
   * The Worker with `id`, with its Account and its Pay group, or
   * `undefined` if there's none.
   */
  findWorker(id: string | undefined): Promise<FoundWorker | undefined>;
  /**
   * `findWorker` for `asker`'s User, as the Worker's page and `get_worker`
   * both see it: `undefined` unless they hold `can_view` on the Worker,
   * whether the Worker exists or not. Each of `actions` is asked in the
   * same BatchCheck as `can_view`, so a page's buttons cost no second round
   * trip. Whether they may view its Account accepts FGA's lag, as only a
   * link hangs on it. Throws `FgaUnavailable` when FGA doesn't answer.
   */
  findWorkerAs<A extends string = never>(
    asker: Asker,
    id: string,
    actions?: readonly A[],
  ): Promise<ViewedWorker<A> | undefined>;
  /**
   * The Accounts in Worker's Copy that `asker`'s User may assign a Worker
   * to, by name: those FGA's ListObjects of `can_add_worker` gives, through
   * Worker's list cache, or every one for an Administrator, leaving out the
   * Archived. Throws `FgaUnavailable` when FGA doesn't answer and nothing is
   * cached.
   */
  listAccounts(asker: Asker): Promise<AssignableAccount[]>;
  /**
   * Every Pay group in Worker's Copy an Administrator may choose for some
   * Worker, with its Legal Entity: those not Archived whose Legal Entity is
   * in the Copy and not Archived, by the Legal Entity's legal name, then
   * the Pay group's name. Which a Worker may be paid in depends on their
   * Country and Account: `payGroupsFor` picks them.
   */
  listPayGroups(): Promise<PayGroupChoice[]>;
  /**
   * Adds a Worker with a new id, by the User. `emailTaken` if another Worker
   * has its email, ignoring case. `accountUnavailable` if its Account isn't
   * in the Copy or is Archived. Only an `administrator` gives it a Pay
   * group: anyone else's starts with none. `payGroupUnavailable` if it may
   * not be paid in it (`mayBePaidIn`). It starts with no Service
   * date or Leaving date unless `input` has one: `serviceNotBeforeStart` or
   * `leavingBeforeStart` if it's out of order with the Start date.
   */
  addWorker(
    input: WorkerInput,
    options?: { administrator?: boolean },
  ): Promise<
    Result<
      Worker,
      | "emailTaken"
      | "accountUnavailable"
      | "payGroupUnavailable"
      | DatesOutOfOrder
    >
  >;
  /**
   * Replaces every field of the Worker with `id`, by the User. An edit that
   * changes nothing writes nothing, leaving its last change as it was.
   * `emailTaken` if another Worker has its email, ignoring case. An
   * Archived Worker is read-only. `accountUnavailable` if its Account isn't
   * in the Copy or is Archived, unless it's the one the Worker has already.
   *
   * Only an `administrator` changes the Pay group, and only when `input`
   * has a `payGroupId` (`null` clears it): anyone else's edit keeps it as
   * it is. `payGroupUnavailable` if it's a new one the Worker may not be
   * paid in (`mayBePaidIn`). Whoever is editing, a Worker who keeps their
   * Pay group but changes Country or Account is refused as
   * `payGroupMismatch` if it no longer fits them there.
   *
   * An `input` without a `serviceDate` or `leavingDate` keeps the Worker's
   * (`null` clears it). Dates that put the Leaving date before the Start
   * date, or the Service date on or after it, are refused by the one being
   * changed (`datesOutOfOrder`): `startAfterLeaving` or
   * `startNotAfterService` for a Start date moved, else
   * `leavingBeforeStart` or `serviceNotBeforeStart`. Whether the User may
   * change any of them is the action's to say.
   *
   * With `samePerson` (ADR 0042), the email stays as it was, and if
   * `input`'s, trimmed and lowercased, differs, the same transaction adds
   * `Email change requested` from it, by the User, to the outbox, for
   * Settings to start an Email change for the Worker's Owner. Asking is no
   * Change: if only the email differs, the Worker and its History stay as
   * they were.
   */
  editWorker(
    id: string,
    input: WorkerInput,
    options?: { samePerson?: boolean; administrator?: boolean },
  ): Promise<
    | Result<
        Worker,
        | "notFound"
        | "archived"
        | "emailTaken"
        | "accountUnavailable"
        | "payGroupUnavailable"
        | DatesOutOfOrder
      >
    | PayGroupMismatch
  >;
  /**
   * Archives the Worker with `id`, by the User: it leaves the list but still
   * opens by its id. Archiving an Archived Worker writes nothing.
   */
  archiveWorker(id: string): Promise<Result<Worker, "notFound">>;
  /**
   * Restores the Archived Worker with `id` to the list, by the User.
   * Restoring a Worker that isn't Archived writes nothing.
   */
  restoreWorker(id: string): Promise<Result<Worker, "notFound">>;
  /**
   * Page `page` (1 by default) of the History of the Worker with `id`,
   * newest first, `size` (`pageSize` by default) to a page. A page past the
   * end is the last. Archived Workers keep theirs. With it, each Account and
   * Pay group its Changes mention that the Copies know, by its current name.
   */
  listChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<WorkerChangesPage>;
  /**
   * Page `page` (1 by default) of the Notes about the Worker with `id`,
   * newest first, `size` (`pageSize` by default) to a page. A page past the
   * end is the last. Archived Workers keep theirs.
   */
  listNotes(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<WorkerNotesPage>;
  /**
   * Adds a Note about the Worker with `id`, by the User, its Author. In one
   * transaction it checks the Worker is there and isn't Archived, and adds
   * the Note. It's not a Change: it writes no History, and leaves the
   * Worker's `version`, `updatedAt` and `updatedBy` as they were. A Note is
   * never changed or removed, so there's no write that would.
   */
  addNote(
    id: string,
    input: NoteInput,
  ): Promise<Result<WorkerNote, "notFound" | "archived">>;
}

const columns = [
  "id",
  "name",
  "role",
  "status",
  "location",
  "country",
  "region",
  "email",
  "startDate",
  "serviceDate",
  "leavingDate",
  "accountId",
  "payGroupId",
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
type WrittenWorker = Pick<Selectable<Workers>, (typeof writtenColumns)[number]>;

/**
 * Every Account a page of Worker Changes names, before or after, the
 * Accounts the Copy doesn't know included.
 */
export function accountIdsOf(page: Pick<ChangesPage, "changes">) {
  return idsOf(page, "accountId");
}

/** Every Pay group a page of Worker Changes names, before or after. */
function payGroupIdsOf(page: Pick<ChangesPage, "changes">) {
  return idsOf(page, "payGroupId");
}

/** Every id in `field` a page of Changes names, before or after. */
function idsOf({ changes }: Pick<ChangesPage, "changes">, field: string) {
  return [
    ...new Set(
      changes
        .flatMap(({ before, after }) => [before?.[field], after[field]])
        .filter((id) => typeof id === "string"),
    ),
  ];
}

/**
 * Worker's data, read and written as `user`, whom writes record as their
 * Author (`authorOf`).
 *
 * A write that changes something bumps the Worker's `version`, and adds its
 * Change to the History and its Event, carrying the Change's `before`, to
 * the outbox in its own transaction, then, once that commits,
 * drains the outbox to `publisher` (`writeAndAnnounce`). A failed or slow
 * drain is logged and leaves the Event for the sweep: the write still
 * succeeds.
 *
 * A write that changes a Worker's Owner, Account, Country or Region also
 * leaves a row in the tuple outbox, through its trigger, which the write then
 * drains to `writer` (ADR 0034), before publishing its Event, likewise
 * logging a failure and succeeding. The drain clears the cached lists of the
 * User making the write too, so an Account Owner sees a Worker they add at
 * once, even while the Account Copy doesn't know them as its Owner.
 */
export function createWorkerData(
  db: Kysely<DB>,
  user: Author,
  publisher: Publisher,
  writer: TupleWriter,
): WorkerData {
  const author = authorOf(user);

  /** Runs `write` in one transaction, announcing what it changed. */
  const announcing = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) => writeAndAnnounce(db, publisher, write);

  /**
   * `announcing`, draining the tuple outbox before publishing, for a write
   * that may change a Worker's Owner, Account, Country or Region.
   */
  const announcingTuples = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) =>
    writeAndAnnounce(db, publisher, write, {
      beforePublishing: () =>
        drainTuplesAfterWrite(db, writer, workerTuples, {
          clearing: [author.email],
        }),
    });

  /** Workers with their Account from the Copy, if it knows it. */
  const withAccount = () =>
    db.selectFrom("workers").select(columns).select(account);

  const viewableWorkers = (asker: Asker) =>
    asker.listViewable("worker", listCache(db));

  /** The Workers `searchWorkers` lists for `query` and `options`, unpaged. */
  const matchingWorkers = (
    query: string,
    {
      visible,
      account: ofAccount,
      country,
      status,
      archived = false,
      misassigned = false,
      eor = false,
      accounts = "all",
    }: WorkerSearch,
  ) => {
    const pattern = contains(query);
    return db
      .selectFrom("workers")
      .$if(visible !== "all", (qb) =>
        qb.where("id", "=", sql<string>`any(${visible}::text[])`),
      )
      .where("archived", "=", archived)
      .$if(ofAccount !== undefined, (qb) =>
        qb.where("accountId", ofAccount === null ? "is" : "=", ofAccount!),
      )
      .$if(accounts !== "all", (qb) =>
        qb.where("accountId", "=", sql<string>`any(${accounts}::text[])`),
      )
      .$if(country !== undefined, (qb) => qb.where("country", "=", country!))
      .$if(status !== undefined, (qb) => qb.where("status", "=", status!))
      .$if(misassigned, (qb) => qb.where(isMisassigned(db)))
      .$if(eor, (qb) => qb.where(isEorWorker(db)))
      .$if(pattern !== undefined, (qb) =>
        qb.where((eb) =>
          eb.or([eb("name", "ilike", pattern!), eb("role", "ilike", pattern!)]),
        ),
      );
  };

  /**
   * The Workers `asker`'s User may see, and what a search of them narrowed
   * by `filters` covers, or `accountWorkersHidden` (`searchWorkersAs`).
   */
  const seenBy = async (
    asker: Asker,
    { account }: WorkerFilters,
  ): Promise<
    Result<{ visible: Viewable } & Covered, "accountWorkersHidden">
  > => {
    const byAccount = typeof account === "string";
    if (
      byAccount &&
      !(await asker.check(`account:${account}`, "can_view_workers"))
    ) {
      return { ok: false, failure: "accountWorkersHidden" };
    }
    const visible = await viewableWorkers(asker);
    return {
      ok: true,
      value: {
        visible,
        covers: byAccount ? "account" : visible === "all" ? "all" : "visible",
      },
    };
  };

  return {
    viewableWorkers,

    async searchWorkers(query, options) {
      const { page = 1, size = pageSize } = options;
      const matching = matchingWorkers(query, options);
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const workers = await matching
        .select(columns)
        .select(account)
        .orderBy("name")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { workers, page: shown, pages, total };
    },

    async searchWorkersAs(asker, query, filters = {}) {
      const seen = await seenBy(asker, filters);
      if (!seen.ok) return seen;
      const { visible, covers } = seen.value;
      const page = await this.searchWorkers(query, { ...filters, visible });
      return { ok: true, value: { ...page, covers } };
    },

    async countWorkers(query, by, options) {
      const { page = 1, size = pageSize } = options;
      const column = countColumns[by];
      // Every count is read, as there are only as many as Countries,
      // statuses or Accounts, and the page cut from them.
      const rows = await matchingWorkers(query, options)
        .select((eb) => [
          eb.ref(column).$castTo<string | null>().as("value"),
          eb.fn.countAll<string>().as("count"),
        ])
        .groupBy(column)
        .orderBy("count", "desc")
        .orderBy("value")
        .execute();
      const total = rows.reduce((sum, { count }) => sum + Number(count), 0);
      const pages = pagesOf(rows.length, size);
      const shown = shownPage(page, pages);
      const start = offsetOf(shown, size);
      const onPage = rows.slice(start, start + size);
      const ids = onPage.flatMap(({ value }) =>
        value === null ? [] : [value],
      );
      const copies =
        by === "account" && ids.length > 0
          ? await db
              .selectFrom("accountCopies")
              .select(["id", "name"])
              .where("id", "in", ids)
              .execute()
          : [];
      return {
        counts: onPage.map(({ value, count }) => ({
          value,
          account: copies.find(({ id }) => id === value) ?? null,
          count: Number(count),
        })),
        page: shown,
        pages,
        total,
        countsTotal: rows.length,
      };
    },

    async countWorkersAs(asker, query, by, filters = {}) {
      const seen = await seenBy(asker, filters);
      if (!seen.ok) return seen;
      const { visible, covers } = seen.value;
      if (by === "account" && covers === "visible") {
        const accounts = await asker.listViewable("account", listCache(db), {
          relation: "can_view_workers",
        });
        const page = await this.countWorkers(query, by, {
          ...filters,
          visible,
          accounts,
        });
        return { ok: true, value: { ...page, covers: "accounts" } };
      }
      const page = await this.countWorkers(query, by, { ...filters, visible });
      return { ok: true, value: { ...page, covers } };
    },

    async findWorker(id) {
      if (id === undefined) return undefined;
      const worker = await withAccount()
        .select(payGroup)
        .where("id", "=", id)
        .executeTakeFirst();
      return (
        worker && {
          ...worker,
          misassigned: whyMisassigned(worker.payGroup, worker),
          employerOfRecord: employerOfRecord(worker.payGroup, worker),
        }
      );
    },

    async findWorkerAs<A extends string = never>(
      asker: Asker,
      id: string,
      actions: readonly A[] = [],
    ) {
      const { can_view, ...may } = await asker.can(`worker:${id}`, [
        "can_view",
        ...actions,
      ]);
      if (!can_view) return undefined;
      const worker = await this.findWorker(id);
      if (!worker) return undefined;
      const [accountViewable, payGroupViewable] = await Promise.all([
        accountViewableBy(asker, worker),
        payGroupViewableBy(asker, worker),
      ]);
      return {
        ...worker,
        may: may as Record<A, boolean>,
        accountViewable,
        payGroupViewable,
      };
    },

    async listAccounts(asker) {
      const addable = await asker.listViewable("account", listCache(db), {
        relation: "can_add_worker",
      });
      return db
        .selectFrom("accountCopies")
        .select(["id", "name"])
        .$if(addable !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${addable}::text[])`),
        )
        .where("archived", "=", false)
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async listPayGroups() {
      const rows = await withLegalEntities(db)
        .select([
          "payGroupCopies.id",
          "payGroupCopies.name",
          "legalEntityCopies.id as legalEntityId",
          "legalEntityCopies.legalName",
          "legalEntityCopies.country",
          "legalEntityCopies.accountId",
        ])
        .where("payGroupCopies.archived", "=", false)
        .where("legalEntityCopies.archived", "=", false)
        .orderBy("legalEntityCopies.legalName")
        .orderBy("legalEntityCopies.id")
        .orderBy("payGroupCopies.name")
        .orderBy("payGroupCopies.id")
        .execute();
      return rows.map(
        ({ id, name, legalEntityId, legalName, country, accountId }) => ({
          id,
          name,
          legalEntity: { id: legalEntityId, legalName, country, accountId },
        }),
      );
    },

    async addWorker(submitted, { administrator = false } = {}) {
      const input = {
        ...submitted,
        serviceDate: submitted.serviceDate ?? null,
        leavingDate: submitted.leavingDate ?? null,
        payGroupId: (administrator && submitted.payGroupId) || null,
      };
      const [outOfOrder] = datesOutOfOrder(input);
      if (outOfOrder) return { ok: false, failure: outOfOrder };
      return emailUnique(() =>
        announcingTuples(
          async (
            trx,
          ): Promise<
            Announced<
              Result<Worker, "accountUnavailable" | "payGroupUnavailable">
            >
          > => {
            if (!(await mayWorkFor(trx, input.accountId))) {
              return { result: { ok: false, failure: "accountUnavailable" } };
            }
            if (
              input.payGroupId !== null &&
              !(await mayBePaidIn(trx, input.payGroupId, input))
            ) {
              return { result: { ok: false, failure: "payGroupUnavailable" } };
            }
            const worker = await trx
              .insertInto("workers")
              .values({
                id: newId(),
                ...input,
                createdBy: author,
                updatedBy: author,
              })
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            return {
              result: { ok: true, value: toWorker(worker) },
              announce: announcementBy(author, "added", worker),
              change: newChange(author, "added", null, worker),
            };
          },
        ),
      );
    },

    async editWorker(
      id,
      submitted,
      { samePerson = false, administrator = false } = {},
    ) {
      return emailUnique(() =>
        announcingTuples(
          async (
            trx,
          ): Promise<
            Announced<
              | Result<
                  Worker,
                  | "notFound"
                  | "archived"
                  | "accountUnavailable"
                  | "payGroupUnavailable"
                  | DatesOutOfOrder
                >
              | PayGroupMismatch
            >
          > => {
            const current = await trx
              .selectFrom("workers")
              .select(columns)
              .where("id", "=", id)
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { result: { ok: false, failure: "notFound" } };
            if (current.archived) {
              return { result: { ok: false, failure: "archived" } };
            }
            const { email, requests: alsoAnnounce } = ownerEmailSave({
              record: { kind: "worker", id: current.id },
              current: current.email,
              submitted: submitted.email,
              samePerson,
              by: author,
            });
            const input = {
              ...submitted,
              email,
              serviceDate:
                submitted.serviceDate === undefined
                  ? current.serviceDate
                  : submitted.serviceDate,
              leavingDate:
                submitted.leavingDate === undefined
                  ? current.leavingDate
                  : submitted.leavingDate,
              payGroupId:
                administrator && submitted.payGroupId !== undefined
                  ? submitted.payGroupId
                  : current.payGroupId,
            };
            if (sameFields(current, input)) {
              return { result: { ok: true, value: current }, alsoAnnounce };
            }
            const [outOfOrder] = datesOutOfOrder(input, current);
            if (outOfOrder) {
              return { result: { ok: false, failure: outOfOrder } };
            }
            if (!(await mayWorkFor(trx, input.accountId, current))) {
              return { result: { ok: false, failure: "accountUnavailable" } };
            }
            if (
              input.payGroupId !== current.payGroupId &&
              input.payGroupId !== null &&
              !(await mayBePaidIn(trx, input.payGroupId, input))
            ) {
              return { result: { ok: false, failure: "payGroupUnavailable" } };
            }
            const mismatch = await payGroupMismatch(trx, current, input);
            if (mismatch) return { result: mismatch };

            const worker = await trx
              .updateTable("workers")
              .set({ ...input, ...changeBy(author) })
              .where("id", "=", id)
              .returning(writtenColumns)
              .executeTakeFirstOrThrow();
            return {
              result: { ok: true, value: toWorker(worker) },
              announce: announcementBy(author, "changed", worker),
              change: newChange(author, "edited", current, worker),
              alsoAnnounce,
            };
          },
        ),
      );
    },

    async archiveWorker(id) {
      return setArchived(id, true);
    },

    async restoreWorker(id) {
      return setArchived(id, false);
    },

    async listChanges(id, { page, size } = {}) {
      const shown = await readHistory(db, {
        record: "worker",
        id,
        page,
        size,
      });
      const ids = accountIdsOf(shown);
      const known =
        ids.length === 0
          ? []
          : await db
              .selectFrom("accountCopies")
              .select(["id", "name", "country", "archived"])
              .where("id", "in", ids)
              .execute();
      const payGroupIds = payGroupIdsOf(shown);
      const payGroups =
        payGroupIds.length === 0
          ? []
          : await db
              .selectFrom("payGroupCopies")
              .leftJoin(
                "legalEntityCopies",
                "legalEntityCopies.id",
                "payGroupCopies.legalEntityId",
              )
              .select([
                "payGroupCopies.id",
                "payGroupCopies.name",
                "payGroupCopies.legalEntityId",
                "legalEntityCopies.legalName",
                "legalEntityCopies.accountId",
              ])
              .where("payGroupCopies.id", "in", payGroupIds)
              .execute();
      return {
        ...shown,
        accounts: Object.fromEntries(known.map((a) => [a.id, a])),
        payGroups: Object.fromEntries(payGroups.map((p) => [p.id, p])),
      };
    },

    async listNotes(id, { page = 1, size = pageSize } = {}) {
      const about = db.selectFrom("notes").where("workerId", "=", id);
      // Counted first, so a page past the end can show the last instead.
      const { count } = await about
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const notes = await about
        .select(noteColumns)
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { notes: notes.map(toNote), page: shown, pages, size, total };
    },

    async addNote(id, { text }) {
      // Its Event joins the outbox in the Note's own transaction, so it goes
      // out only once the Note is in. It's no Change: no History, no bump.
      return announcing(
        async (
          trx,
        ): Promise<Announced<Result<WorkerNote, "notFound" | "archived">>> => {
          // Shared, so an Archive waits for the Note, and the Note for it.
          const worker = await trx
            .selectFrom("workers")
            .select("archived")
            .where("id", "=", id)
            .forShare()
            .executeTakeFirst();
          if (!worker) return { result: { ok: false, failure: "notFound" } };
          if (worker.archived) {
            return { result: { ok: false, failure: "archived" } };
          }
          const note = await trx
            .insertInto("notes")
            .values({ id: newId(), workerId: id, text, author })
            .returning(noteColumns)
            .executeTakeFirstOrThrow();
          return {
            result: { ok: true, value: toNote(note) },
            announce: {
              source: workerSource,
              detailType: noteDetailTypes.workerNoteAdded,
              detail: { id: note.id, by: author, worker: id },
            },
          };
        },
      );
    },
  };

  /** Archives or restores the Worker with `id`, writing only a change. */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<Worker, "notFound">> {
    return announcing(
      async (trx): Promise<Announced<Result<Worker, "notFound">>> => {
        const current = await trx
          .selectFrom("workers")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: { ok: false, failure: "notFound" } };
        if (current.archived === archived) {
          return { result: { ok: true, value: current } };
        }

        const worker = await trx
          .updateTable("workers")
          .set({ archived, ...changeBy(author) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        const kind = archived ? "archived" : "restored";
        return {
          result: { ok: true, value: toWorker(worker) },
          announce: announcementBy(author, kind, worker),
          change: newChange(author, kind, current, worker),
        };
      },
    );
  }
}

/**
 * Moves every Worker whose email, trimmed and lowercased, is `from` to `to`,
 * for Settings' `Email changed` (ADR 0031). Each move is Worker's normal
 * write, by System: in its own transaction it bumps the Worker's `version`,
 * adds an `edited` Change by System, its `reason` the Email change, to the
 * History, and `Worker changed` to the outbox, then drains it to
 * `publisher`. Archived Workers move too, and stay Archived.
 *
 * A Worker no longer on `from` when its turn comes is left alone, so a
 * duplicate or stale Event changes nothing.
 *
 * Each move drains the tuple outbox its trigger filled to `writer` (ADR
 * 0034) before publishing its Event, logging a failure.
 *
 * Where another Worker already has `to` (one whose User Access never made,
 * which the User now takes over: ADR 0031's consequences), the Worker stays
 * on `from`, since two Workers can't share an email (`workers_email_key`)
 * and no retry would change that. It logs a warning naming both, for an
 * Administrator to settle, and the Event succeeds.
 */
export async function moveWorkerEmail(
  db: Kysely<DB>,
  publisher: Publisher,
  writer: TupleWriter,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
): Promise<void> {
  if (from === to) return;
  const matching = await db
    .selectFrom("workers")
    .select("id")
    .where(sql<string>`lower(trim(email))`, "=", from)
    .orderBy("id")
    .execute();
  for (const { id } of matching) {
    await writeAndAnnounce(
      db,
      publisher,
      async (trx): Promise<Announced<void>> => {
        const current = await trx
          .selectFrom("workers")
          .select(columns)
          .where("id", "=", id)
          .where(sql<string>`lower(trim(email))`, "=", from)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: undefined };
        const holder = await trx
          .selectFrom("workers")
          .select("id")
          .where(sql<string>`lower(email)`, "=", to)
          .where("id", "!=", id)
          .executeTakeFirst();
        if (holder) {
          console.warn(
            `Left Worker ${id} on its old email for an Email change: Worker ${holder.id} already has the new one`,
          );
          return { result: undefined };
        }
        const worker = await trx
          .updateTable("workers")
          .set({ email: to, ...changeBy(SYSTEM) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        return {
          result: undefined,
          announce: announcementBy(SYSTEM, "changed", worker),
          change: {
            ...newChange(SYSTEM, "edited", current, worker),
            reason: emailChangeReason,
          },
        };
      },
      {
        beforePublishing: () => drainTuplesAfterWrite(db, writer, workerTuples),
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
}: Pick<Selectable<Notes>, (typeof noteColumns)[number]>): WorkerNote {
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

/** The Event of `kind` by `author` announcing `worker`, as the write left it. */
function announcementBy(
  author: Author,
  kind: EventKind,
  worker: WrittenWorker,
): WorkerEvent {
  return {
    source: workerSource,
    detailType: workerDetailTypes[kind],
    detail: { id: newId(), by: author, worker: toWorkerRecord(worker) },
  };
}

/**
 * The Change of `kind` to `worker` by `author`, for `writeAndAnnounce` to
 * add to its History: `before` is the Worker as it was, `null` for one just
 * added.
 */
function newChange(
  author: Author,
  kind: ChangeKind,
  before: Worker | null,
  worker: WrittenWorker,
): NewChange {
  return { record: "worker", kind, by: author, before, after: worker };
}

/** A Worker's Account from the Copy, or `null` if it doesn't know it. */
function account(eb: ExpressionBuilder<DB, "workers">) {
  return jsonObjectFrom(
    eb
      .selectFrom("accountCopies")
      .select(["id", "name", "country", "archived"])
      .whereRef("accountCopies.id", "=", "workers.accountId"),
  ).as("account");
}

/**
 * The Copy's Pay groups joined to their Legal Entities, leaving out any
 * whose Legal Entity the Copy doesn't know yet.
 */
function withLegalEntities(db: Pick<QueryCreator<DB>, "selectFrom">) {
  return db
    .selectFrom("payGroupCopies")
    .innerJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    );
}

/**
 * A Worker's Pay group from the Copy, with its Legal Entity, or `null` if it
 * has none or the Copy doesn't know it.
 */
function payGroup(eb: ExpressionBuilder<DB, "workers">) {
  return jsonObjectFrom(
    eb
      .selectFrom("payGroupCopies")
      .select([
        "payGroupCopies.id",
        "payGroupCopies.name",
        "payGroupCopies.legalEntityId",
        "archived",
      ])
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom("legalEntityCopies")
            .select(["id", "legalName", "country", "accountId", "archived"])
            .whereRef(
              "legalEntityCopies.id",
              "=",
              "payGroupCopies.legalEntityId",
            ),
        ).as("legalEntity"),
      )
      .whereRef("payGroupCopies.id", "=", "workers.payGroupId"),
  ).as("payGroup");
}

/**
 * Whether a Worker is Misassigned, as `whyMisassigned` works it out: in a
 * Pay group the Copy knows, whose Legal Entity the Copy knows, with either
 * Archived, or the Legal Entity in another Country, or another Account's.
 * Home counts them by the same rule over its own Copies (`countMisassigned`
 * in its `workforce.server.ts`): change one, change the other.
 */
function isMisassigned(db: Pick<QueryCreator<DB>, "selectFrom">) {
  return (worker: ExpressionBuilder<DB, "workers">) =>
    worker.exists(
      withLegalEntities(db)
        .select(sql.lit(1).as("one"))
        .where("payGroupCopies.id", "=", worker.ref("workers.payGroupId"))
        .where((eb) =>
          eb.or([
            eb("payGroupCopies.archived", "=", true),
            eb("legalEntityCopies.archived", "=", true),
            eb(
              "legalEntityCopies.country",
              "<>",
              worker.ref("workers.country"),
            ),
            eb.and([
              eb("legalEntityCopies.accountId", "is not", null),
              eb(
                "legalEntityCopies.accountId",
                "is distinct from",
                worker.ref("workers.accountId"),
              ),
            ]),
          ]),
        ),
    );
}

/**
 * The Internal Legal Entity that employs a Worker in `payGroup` as an EOR
 * worker (ADR 0064), or `null` if they aren't one: an EOR worker has an
 * Account, and their Pay group's Legal Entity is Internal. An Unallocated
 * Worker in an Internal Pay group isn't one, nor is a Worker with no Pay
 * group, or whose Pay group or Legal Entity the Copies don't know yet.
 * Whether either is Archived, or fits, doesn't matter: they're still paid
 * there. Worked out as a Worker is read, never stored.
 */
function employerOfRecord(
  payGroup: WorkerPayGroup | null,
  worker: { accountId: string | null },
): PayGroupLegalEntity | null {
  const legalEntity = payGroup?.legalEntity;
  if (!legalEntity || worker.accountId === null) return null;
  return legalEntity.accountId === null ? legalEntity : null;
}

/**
 * Whether a Worker is an EOR worker, as `employerOfRecord` works it out:
 * with an Account, in a Pay group the Copy knows, whose Legal Entity the
 * Copy knows and is Internal.
 */
function isEorWorker(db: Pick<QueryCreator<DB>, "selectFrom">) {
  return (worker: ExpressionBuilder<DB, "workers">) =>
    worker.and([
      worker("workers.accountId", "is not", null),
      worker.exists(
        withLegalEntities(db)
          .select(sql.lit(1).as("one"))
          .where("payGroupCopies.id", "=", worker.ref("workers.payGroupId"))
          .where("legalEntityCopies.accountId", "is", null),
      ),
    ]);
}

/** A Worker as a page shows it, from the row a write returned. */
function toWorker(worker: WrittenWorker): Worker {
  return Object.fromEntries(
    columns.map((column) => [column, worker[column]]),
  ) as Worker;
}

/** A Worker as its Events carry it. */
export function toWorkerRecord({
  updatedAt,
  ...worker
}: WrittenWorker): WorkerRecord {
  return { ...worker, updatedAt: updatedAt.toISOString() };
}

/**
 * Whether a Worker may be assigned to the Account with `accountId`: none, the
 * one it has already (though Archived or unknown since), or one in the Copy
 * that isn't Archived.
 */
async function mayWorkFor(
  trx: Transaction<DB>,
  accountId: string | null,
  current?: Worker,
) {
  if (accountId === null || accountId === current?.accountId) return true;
  const account = await trx
    .selectFrom("accountCopies")
    .select("id")
    .where("id", "=", accountId)
    .where("archived", "=", false)
    .executeTakeFirst();
  return account !== undefined;
}

/**
 * Whether a Worker in `worker`'s Country and Account may newly be paid in
 * the Pay group with `payGroupId` (ADR 0061): one in the Copy, not
 * Archived, whose Legal Entity is in the Copy, not Archived, and fits the
 * Worker (`fitsWorker`).
 */
async function mayBePaidIn(
  trx: Transaction<DB>,
  payGroupId: string,
  worker: WorkerPlace,
) {
  const legalEntity = await withLegalEntities(trx)
    .select(["legalEntityCopies.country", "legalEntityCopies.accountId"])
    .where("payGroupCopies.id", "=", payGroupId)
    .where("payGroupCopies.archived", "=", false)
    .where("legalEntityCopies.archived", "=", false)
    .executeTakeFirst();
  return legalEntity !== undefined && fitsWorker(legalEntity, worker);
}

/**
 * Why a Worker who keeps their Pay group may not change Country or Account:
 * its Legal Entity isn't registered in the new Country, or belongs to an
 * Account that isn't the new one (ADR 0061). `misfits` are those of the
 * changes it no longer fits (`mismatches`), for the form to show the
 * refusal beside the Country or the Account.
 */
export interface PayGroupMismatch {
  ok: false;
  failure: "payGroupMismatch";
  payGroup: { id: string; name: string; legalName: string };
  misfits: Misfit[];
}

/**
 * The `PayGroupMismatch` of an edit from `current` to `input` that keeps
 * the Pay group but changes the Country or Account it no longer fits, or
 * `undefined`. Whether either is Archived doesn't matter here, and a Pay
 * group or Legal Entity the Copy doesn't know never refuses.
 */
async function payGroupMismatch(
  trx: Transaction<DB>,
  current: Worker,
  input: WorkerPlace & { payGroupId: string | null },
): Promise<PayGroupMismatch | undefined> {
  if (
    input.payGroupId === null ||
    input.payGroupId !== current.payGroupId ||
    (input.country === current.country && input.accountId === current.accountId)
  ) {
    return undefined;
  }
  const payGroup = await withLegalEntities(trx)
    .select([
      "payGroupCopies.id",
      "payGroupCopies.name",
      "legalEntityCopies.legalName",
      "legalEntityCopies.country",
      "legalEntityCopies.accountId",
    ])
    .where("payGroupCopies.id", "=", input.payGroupId)
    .executeTakeFirst();
  if (!payGroup) return undefined;
  const { country, accountId, ...named } = payGroup;
  const misfits = mismatches({ country, accountId }, current, input);
  return misfits.length === 0
    ? undefined
    : { ok: false, failure: "payGroupMismatch", payGroup: named, misfits };
}

/** Whether `input` would leave every field of `worker` as it is. */
function sameFields(worker: Worker, input: WorkerInput) {
  return (Object.keys(input) as (keyof WorkerInput)[]).every(
    (field) => worker[field] === input[field],
  );
}

/**
 * Runs `write`, turning a clash on `workers_email_key`, the unique index on
 * `lower(email)`, into `emailTaken`. The index decides, so two Users saving
 * the same email at once can't both have it.
 */
async function emailUnique<T>(
  write: () => Promise<T>,
): Promise<T | { ok: false; failure: "emailTaken" }> {
  try {
    return await write();
  } catch (error) {
    if (isEmailTaken(error)) return { ok: false, failure: "emailTaken" };
    throw error;
  }
}

function isEmailTaken(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === "workers_email_key"
  );
}

/**
 * The request's `WorkerData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const workerDataContext = createContext<WorkerData>();

/**
 * Whether `asker`'s User may view the Account the Worker works for, so its
 * page and `get_worker` link it: false for a Worker with none. It accepts
 * FGA's lag, as only a link hangs on it.
 */
async function accountViewableBy(
  asker: Asker,
  worker: { accountId: string | null },
): Promise<boolean> {
  if (worker.accountId === null) return false;
  const [viewable] = await asker.checkEach([
    { object: `account:${worker.accountId}`, relation: "can_view" },
  ]);
  return viewable === true;
}
