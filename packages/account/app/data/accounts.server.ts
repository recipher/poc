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
  toEmailKey,
} from "@poc/events";
import {
  ownerEmailSave,
  writeAndAnnounce,
  type Announced,
  type Publisher,
} from "@poc/events/server";
import {
  type Asker,
  coveredByAccountTeam,
  knownUserObject,
  platform,
  type Viewable,
} from "@poc/fga";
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

import {
  accountRoles,
  type AccountRole,
  type AccountStatus,
} from "../../db/values.ts";
import type {
  Accounts,
  DB,
  LegalEntityCopies,
  Notes,
  WorkerCopies,
} from "../../db/types.ts";
import type {
  AccountInput,
  MemberInput,
  NoteInput,
} from "./account-input.server.ts";
import {
  daysOf,
  findAccountHolidays,
  type AccountDays,
  type AccountHolidays,
  type Closure,
} from "./account-days.server.ts";
import { accountTuples } from "./account-tuples.server.ts";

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

export type ViewedAccount<A extends string = never> = Account & {
  may: Record<A, boolean>;
};

export interface AccountsPage {
  accounts: Account[];
  page: number;
  pages: number;
  total: number;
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

export interface AccountLegalEntitiesPage {
  legalEntities: AccountLegalEntity[];
  page: number;
  pages: number;
  size: number;
  total: number;
}

export interface AccountWorkersPage {
  workers: AccountWorker[];
  page: number;
  pages: number;
  size: number;
  total: number;
}

export type AccountNote = Pick<Selectable<Notes>, "id" | "text" | "at"> & {
  by: Author;
};

export interface AccountNotesPage {
  notes: AccountNote[];
  page: number;
  pages: number;
  size: number;
  total: number;
}

export interface AccountMember {
  email: string;
  roles: AccountRole[];
}

type MembersFailure = "notFound" | "archived";

type MembersResult<F extends string> =
  | { ok: true; value: AccountMember[] }
  | { ok: false; failure: MembersFailure | F };

/**
 * A change to an Account's Closures and Worked Holidays: both after, or why
 * it failed. Not `Result`, a conditional type, which TypeScript can't
 * resolve while `F` is a type parameter, as it is in `changingDays`.
 */
type DaysResult<F extends string> =
  { ok: true; value: AccountDays } | { ok: false; failure: MembersFailure | F };

type AccountParts = { members: AccountMember[] } & AccountDays;

export interface AccountFilters {
  country?: Account["country"];
  status?: AccountStatus;
  archived?: boolean;
  page?: number;
  size?: number;
}

export interface AccountSearch extends AccountFilters {
  visible: Viewable;
}

export interface AccountData {
  /**
   * The Accounts `asker`'s User may see (ADR 0035): `"all"` for an
   * Administrator, or else the ids FGA lists for `can_view` on `account`,
   * through Account's list cache. Throws `FgaUnavailable` when FGA doesn't
   * answer and nothing is cached.
   */
  viewableAccounts(asker: Asker): Promise<Viewable>;
  searchAccounts(query: string, options: AccountSearch): Promise<AccountsPage>;
  searchAccountsAs(
    asker: Asker,
    query: string,
    filters?: AccountFilters,
  ): Promise<AccountsPage>;
  findAccount(id: string | undefined): Promise<Account | undefined>;
  /**
   * `findAccount` for `asker`'s User, as the Account's page and
   * `get_account` both see it: `undefined` unless they hold `can_view` on
   * the Account, whether the Account exists or not. Each of `actions` is
   * asked in the same BatchCheck as `can_view`, so a page's buttons cost no
   * second round trip. Throws `FgaUnavailable` when FGA doesn't answer.
   */
  findAccountAs<A extends string = never>(
    asker: Asker,
    id: string,
    actions?: readonly A[],
  ): Promise<ViewedAccount<A> | undefined>;
  listAccountWorkers(
    accountId: string,
    options?: { page?: number },
  ): Promise<AccountWorkersPage>;
  listAccountLegalEntities(
    accountId: string,
    options?: { page?: number },
  ): Promise<AccountLegalEntitiesPage>;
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
  archiveAccount(id: string): Promise<Result<Account, "notFound">>;
  restoreAccount(id: string): Promise<Result<Account, "notFound">>;
  listChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<ChangesPage>;
  listNotes(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<AccountNotesPage>;
  listMembers(id: string): Promise<AccountMember[]>;
  /**
   * Adds `input`'s email, trimmed and lowercased, as an Account member of
   * the Account with `id` holding `input`'s roles, by the User, resolving
   * to its members after. Refused for an email that isn't on the Owner's
   * domain (`otherDomain`), matched exactly, ignoring case, whoever adds
   * it; for the Owner (`owner`); for someone who's already a member
   * (`alreadyMember`); and while the Account is Archived.
   *
   * Every change to an Account's members is a Change to the Account (an
   * `edited` one, holding `members`), announced as `Account changed`
   * carrying its members, and enqueues its tuples (ADR 0034).
   */
  addMember(
    id: string,
    input: MemberInput,
  ): Promise<
    Result<
      AccountMember[],
      MembersFailure | "otherDomain" | "owner" | "alreadyMember"
    >
  >;
  /**
   * `addMember` for a User who may manage the Account's members, whom
   * `askers` ask as. Someone who may only because their Account team covers
   * it can't add anyone in a team that covers it, themselves included
   * (`coversAccount`), as a role would let them see its Workers or exchange
   * its files (ADR 0123). Throws `FgaUnavailable` when FGA doesn't answer.
   */
  addMemberAs(
    askers: MemberAskers,
    id: string,
    input: MemberInput,
  ): Promise<
    Result<
      AccountMember[],
      | MembersFailure
      | "otherDomain"
      | "owner"
      | "alreadyMember"
      | "coversAccount"
    >
  >;
  changeMemberRoles(
    id: string,
    input: { email: string; roles: readonly AccountRole[] },
  ): Promise<Result<AccountMember[], MembersFailure | "notMember">>;
  /** `changeMemberRoles`, with `addMemberAs`'s limit. */
  changeMemberRolesAs(
    askers: MemberAskers,
    id: string,
    input: { email: string; roles: readonly AccountRole[] },
  ): Promise<
    Result<AccountMember[], MembersFailure | "notMember" | "coversAccount">
  >;
  removeMember(
    id: string,
    email: string,
  ): Promise<Result<AccountMember[], MembersFailure | "notMember">>;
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
  findAccountHolidays(
    id: string,
    year: number,
  ): Promise<AccountHolidays | undefined>;
  addClosure(
    id: string,
    closure: Closure,
  ): Promise<DaysResult<"alreadyClosed" | "worked">>;
  removeClosure(id: string, date: string): Promise<DaysResult<"notClosed">>;
  addWorkedHoliday(
    id: string,
    date: string,
  ): Promise<DaysResult<"alreadyWorked" | "closed">>;
  removeWorkedHoliday(
    id: string,
    date: string,
  ): Promise<DaysResult<"notWorked">>;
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

export const writtenColumns = [
  ...columns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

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
/** Asks FGA as the User who writes, and as another, by email. */
export interface MemberAskers {
  asker: Asker;
  askerFor: (email: string) => Asker;
}

/**
 * Whether an Account team member would give a role to someone whose Account
 * team covers the Account `id`: neither its Owner nor an Administrator, whom
 * nothing limits. An email FGA can't know covers nothing.
 */
async function grantsOwnTeam(
  { asker, askerFor }: MemberAskers,
  id: string,
  email: string,
): Promise<boolean> {
  if (!knownUserObject(email)) return false;
  const live = { mutation: true };
  const account = `account:${id}`;
  if (await asker.check(account, "owner", live)) return false;
  if (await asker.check(platform, "administrator", live)) return false;
  return askerFor(toEmailKey(email)).check(account, coveredByAccountTeam, live);
}

export function createAccountData(
  db: Kysely<DB>,
  user: Author,
  publisher: Publisher,
  writer: TupleWriter,
): AccountData {
  const author = authorOf(user);

  const announcing = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) => writeAndAnnounce(db, publisher, write);

  const announcingTuples = <R>(
    write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  ) =>
    writeAndAnnounce(db, publisher, write, {
      beforePublishing: () =>
        drainTuplesAfterWrite(db, writer, accountTuples, {
          // Changing an Account's Country can take it out of its Author's
          // coverage (ADR 0123), which its tuples don't say.
          clearing: [author.email],
        }),
    });

  return {
    async viewableAccounts(asker) {
      return asker.listViewable("account", listCache(db));
    },

    async searchAccounts(
      query,
      { visible, country, status, archived = false, page = 1, size = pageSize },
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("accounts")
        .$if(visible !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${visible}::text[])`),
        )
        .where("archived", "=", archived)
        .$if(country !== undefined, (qb) => qb.where("country", "=", country!))
        .$if(status !== undefined, (qb) => qb.where("status", "=", status!))
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("name", "ilike", pattern!),
              eb("ownerEmail", "ilike", pattern!),
            ]),
          ),
        );
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const accounts = await matching
        .select(columns)
        .orderBy("name")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { accounts, page: shown, pages, total };
    },

    async searchAccountsAs(asker, query, filters = {}) {
      const visible = await this.viewableAccounts(asker);
      return this.searchAccounts(query, { ...filters, visible });
    },

    async findAccount(id) {
      if (id === undefined) return undefined;
      return db
        .selectFrom("accounts")
        .select(columns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async findAccountAs<A extends string = never>(
      asker: Asker,
      id: string,
      actions: readonly A[] = [],
    ) {
      const { can_view, ...may } = await asker.can(`account:${id}`, [
        "can_view",
        ...actions,
      ]);
      if (!can_view) return undefined;
      const account = await this.findAccount(id);
      return account && { ...account, may: may as Record<A, boolean> };
    },

    async listAccountWorkers(accountId, { page = 1 } = {}) {
      const working = db
        .selectFrom("workerCopies")
        .where("accountId", "=", accountId)
        .where("archived", "=", false);
      const { count } = await working
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, pageSize);
      const shown = shownPage(page, pages);
      const workers = await working
        .select(["id", "name", "role", "status", "country"])
        .orderBy("name")
        .orderBy("id")
        .limit(pageSize)
        .offset(offsetOf(shown, pageSize))
        .execute();
      return { workers, page: shown, pages, size: pageSize, total };
    },

    async listAccountLegalEntities(accountId, { page = 1 } = {}) {
      const belonging = db
        .selectFrom("legalEntityCopies")
        .where("accountId", "=", accountId);
      const { count } = await belonging
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, pageSize);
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
      return { legalEntities, page: shown, pages, size: pageSize, total };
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
          announce: announcementBy(author, "added", account, {
            members: [],
            closures: [],
            workedHolidays: [],
          }),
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

          const membersBefore = await membersOf(trx, id);
          const account = await trx
            .updateTable("accounts")
            .set({ ...input, ...changeBy(author) })
            .where("id", "=", id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          const members = await dropOwnerAsMember(trx, account);
          return {
            result: { ok: true, value: toAccount(account) },
            announce: announcementBy(author, "changed", account, {
              members,
              ...(await daysOf(trx, id)),
            }),
            change: newChange(
              author,
              "edited",
              { ...current, members: membersBefore },
              { ...account, members },
            ),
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

    async listMembers(id) {
      return membersOf(db, id);
    },

    async addMember(id, { email: typed, roles }) {
      const email = toEmailKey(typed);
      return changingMembers(id, async (trx, account, members) => {
        const owner = toEmailKey(account.ownerEmail);
        if (email === owner) return "owner";
        if (domainOf(email) !== domainOf(owner)) return "otherDomain";
        if (members.some((member) => member.email === email)) {
          return "alreadyMember";
        }
        await setRoles(trx, id, email, roles);
      });
    },

    async addMemberAs(askers, id, input) {
      if (await grantsOwnTeam(askers, id, input.email)) {
        return { ok: false, failure: "coversAccount" };
      }
      return this.addMember(id, input);
    },

    async changeMemberRoles(id, { email: typed, roles }) {
      const email = toEmailKey(typed);
      return changingMembers(id, async (trx, _account, members) => {
        if (!members.some((member) => member.email === email)) {
          return "notMember";
        }
        await setRoles(trx, id, email, roles);
      });
    },

    async changeMemberRolesAs(askers, id, input) {
      if (await grantsOwnTeam(askers, id, input.email)) {
        return { ok: false, failure: "coversAccount" };
      }
      return this.changeMemberRoles(id, input);
    },

    async removeMember(id, email) {
      return this.changeMemberRoles(id, { email, roles: [] });
    },

    async findAccountHolidays(id, year) {
      return findAccountHolidays(db, id, year);
    },

    async addClosure(id, { date, name }) {
      return changingDays(id, async (trx, { closures, workedHolidays }) => {
        if (closures.some((closure) => closure.date === date)) {
          return "alreadyClosed";
        }
        if (workedHolidays.some((worked) => worked.date === date)) {
          return "worked";
        }
        await trx
          .insertInto("accountClosures")
          .values({
            accountId: id,
            date,
            name: name?.trim() || null,
            createdBy: author,
          })
          .execute();
      });
    },

    async removeClosure(id, date) {
      return changingDays(id, async (trx) => {
        const removed = await trx
          .deleteFrom("accountClosures")
          .where("accountId", "=", id)
          .where("date", "=", date)
          .executeTakeFirst();
        if (removed.numDeletedRows === 0n) return "notClosed";
      });
    },

    async addWorkedHoliday(id, date) {
      return changingDays(id, async (trx, { closures, workedHolidays }) => {
        if (workedHolidays.some((worked) => worked.date === date)) {
          return "alreadyWorked";
        }
        if (closures.some((closure) => closure.date === date)) return "closed";
        await trx
          .insertInto("accountWorkedHolidays")
          .values({ accountId: id, date, createdBy: author })
          .execute();
      });
    },

    async removeWorkedHoliday(id, date) {
      return changingDays(id, async (trx) => {
        const removed = await trx
          .deleteFrom("accountWorkedHolidays")
          .where("accountId", "=", id)
          .where("date", "=", date)
          .executeTakeFirst();
        if (removed.numDeletedRows === 0n) return "notWorked";
      });
    },

    async listChanges(id, { page, size } = {}) {
      return readHistory(db, { record: "account", id, page, size });
    },

    async listNotes(id, { page = 1, size = pageSize } = {}) {
      const notes = db.selectFrom("notes").where("accountId", "=", id);
      const { count } = await notes
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const total = Number(count);
      const pages = pagesOf(total, size);
      const shown = shownPage(page, pages);
      const rows = await notes
        .select(noteColumns)
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      return { notes: rows.map(toNote), page: shown, pages, size, total };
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
          announce: announcementBy(
            author,
            kind,
            account,
            await partsOf(trx, id),
          ),
          change: newChange(author, kind, current, account),
        };
      },
    );
  }

  async function changingMembers<F extends string>(
    id: string,
    change: (
      trx: Transaction<DB>,
      account: Account,
      members: AccountMember[],
    ) => Promise<F | undefined>,
  ): Promise<MembersResult<F>> {
    return announcingTuples(
      async (trx): Promise<Announced<MembersResult<F>>> => {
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
        const before = await membersOf(trx, id);
        const failure = await change(trx, current, before);
        if (failure !== undefined) return { result: { ok: false, failure } };
        const members = await membersOf(trx, id);
        if (JSON.stringify(members) === JSON.stringify(before)) {
          return { result: { ok: true, value: members } };
        }

        const account = await trx
          .updateTable("accounts")
          .set(changeBy(author))
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        return {
          result: { ok: true, value: members },
          announce: announcementBy(author, "changed", account, {
            members,
            ...(await daysOf(trx, id)),
          }),
          change: newChange(
            author,
            "edited",
            { ...current, members: before },
            { ...account, members },
          ),
        };
      },
    );
  }

  /**
   * Runs `change` on the Closures and Worked Holidays of the Account with
   * `id`, locked, unless it's Archived, as one write: unless `change`
   * refuses, which it must if it would change nothing, it bumps the Account's `version`, adds an `edited` Change holding
   * `closures` and `workedHolidays` and announces `Account changed`,
   * carrying them. Locking the Account serialises its writes, so two at
   * once can't both pass `change`'s checks. `change` refuses by returning
   * its failure.
   */
  async function changingDays<F extends string>(
    id: string,
    change: (trx: Transaction<DB>, days: AccountDays) => Promise<F | undefined>,
  ): Promise<DaysResult<F>> {
    return announcing(async (trx): Promise<Announced<DaysResult<F>>> => {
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
      const before = await daysOf(trx, id);
      const failure = await change(trx, before);
      if (failure !== undefined) return { result: { ok: false, failure } };
      const days = await daysOf(trx, id);
      const account = await trx
        .updateTable("accounts")
        .set(changeBy(author))
        .where("id", "=", id)
        .returning(writtenColumns)
        .executeTakeFirstOrThrow();
      return {
        result: { ok: true, value: days },
        announce: announcementBy(author, "changed", account, {
          members: await membersOf(trx, id),
          ...days,
        }),
        change: newChange(
          author,
          "edited",
          { ...current, ...before },
          { ...account, ...days },
        ),
      };
    });
  }
}

async function partsOf(db: Kysely<DB>, id: string): Promise<AccountParts> {
  const [members, days] = await Promise.all([
    membersOf(db, id),
    daysOf(db, id),
  ]);
  return { members, ...days };
}

async function membersOf(db: Kysely<DB>, id: string): Promise<AccountMember[]> {
  const rows = await db
    .selectFrom("accountMembers")
    .select(["email", "roles"])
    .where("accountId", "=", id)
    .where(sql<number>`cardinality(roles)`, ">", 0)
    .orderBy("email")
    .execute();
  return rows.map(({ email, roles }) => ({ email, roles: inOrder(roles) }));
}

const inOrder = (roles: readonly AccountRole[]) =>
  accountRoles.filter((role) => roles.includes(role));

/**
 * Gives `email` exactly `roles` on the Account with `id`, adding them as a
 * member if they aren't one. With none, they're removed: their row stays,
 * holding no role, as the App's role may not delete.
 */
async function setRoles(
  trx: Transaction<DB>,
  id: string,
  email: string,
  roles: readonly AccountRole[],
): Promise<void> {
  const held = inOrder(roles);
  await trx
    .insertInto("accountMembers")
    .values({ accountId: id, email, roles: held })
    .onConflict((oc) =>
      oc.columns(["accountId", "email"]).doUpdateSet({ roles: held }),
    )
    .execute();
}

async function dropOwnerAsMember(
  trx: Transaction<DB>,
  account: Pick<Account, "id" | "ownerEmail">,
): Promise<AccountMember[]> {
  await trx
    .updateTable("accountMembers")
    .set({ roles: [] })
    .where("accountId", "=", account.id)
    .where("email", "=", toEmailKey(account.ownerEmail))
    .where(sql<number>`cardinality(roles)`, ">", 0)
    .execute();
  return membersOf(trx, account.id);
}

const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1);

/**
 * Moves `from` to `to` on every Account it owns or is an Account member of,
 * for Settings' `Email changed` (ADR 0031). An Owner email is matched
 * trimmed and lowercased. A member keeps their roles on the new email, even
 * on another domain: the same-domain rule applies only when one's added.
 * Each move is Account's normal write, by System: in its own transaction it
 * bumps the Account's `version`, adds an `edited` Change by System, its
 * `reason` the Email change, to the History, and `Account changed` to the
 * outbox, then drains it to `publisher`. Archived Accounts move too, and
 * stay Archived.
 *
 * An Account `from` no longer owns or is a member of when its turn comes is
 * left alone, so a duplicate or stale Event changes nothing. Owner emails
 * needn't be unique, so the new email already owning Accounts is no clash.
 * Where the new email is already a member, it gets the roles of both; where
 * it's the Owner, the moved membership is dropped, so nobody is both. The
 * old email's member row stays, holding no role, as the App's role may not
 * delete.
 *
 * Each move drains the tuple outbox its trigger filled to `writer` (ADR
 * 0034) before publishing its Event, logging a failure.
 */
export async function moveEmail(
  db: Kysely<DB>,
  publisher: Publisher,
  writer: TupleWriter,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
): Promise<void> {
  if (from === to) return;
  const touched = await db
    .selectFrom("accounts")
    .select("id")
    .where(({ eb, exists, or, selectFrom }) =>
      or([
        eb(sql<string>`lower(trim(owner_email))`, "=", from),
        exists(
          selectFrom("accountMembers")
            .select("accountMembers.accountId")
            .whereRef("accountMembers.accountId", "=", "accounts.id")
            .where("accountMembers.email", "=", from)
            .where(sql<number>`cardinality(roles)`, ">", 0),
        ),
      ]),
    )
    .orderBy("id")
    .execute();
  for (const { id } of touched) {
    await writeAndAnnounce(
      db,
      publisher,
      async (trx): Promise<Announced<void>> => {
        const current = await trx
          .selectFrom("accounts")
          .select(columns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: undefined };
        const owned = toEmailKey(current.ownerEmail) === from;
        const membersBefore = await membersOf(trx, id);
        const moving = membersBefore.find(({ email }) => email === from);
        if (!owned && !moving) return { result: undefined };

        if (moving) {
          const joining = membersBefore.find(({ email }) => email === to);
          await setRoles(trx, id, to, [
            ...(joining?.roles ?? []),
            ...moving.roles,
          ]);
          await setRoles(trx, id, from, []);
        }
        const account = await trx
          .updateTable("accounts")
          .set({ ...(owned && { ownerEmail: to }), ...changeBy(SYSTEM) })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        const members = await dropOwnerAsMember(trx, account);
        return {
          result: undefined,
          announce: announcementBy(SYSTEM, "changed", account, {
            members,
            ...(await daysOf(trx, id)),
          }),
          change: {
            ...newChange(
              SYSTEM,
              "edited",
              { ...current, members: membersBefore },
              { ...account, members },
            ),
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

const noteColumns = ["id", "text", "author", "at"] as const;

function toNote({
  author,
  ...note
}: Pick<Selectable<Notes>, (typeof noteColumns)[number]>): AccountNote {
  return { ...note, by: authorOf(author) };
}

function changeBy(author: Author) {
  return {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };
}

function announcementBy(
  author: Author,
  kind: EventKind,
  account: WrittenAccount,
  parts: AccountParts,
): AccountEvent {
  return {
    source: accountSource,
    detailType: accountDetailTypes[kind],
    detail: {
      id: newId(),
      by: author,
      account: toAccountRecord(account, parts),
    },
  };
}

function newChange(
  author: Author,
  kind: ChangeKind,
  before: (Account & Partial<AccountParts>) | null,
  account: WrittenAccount & Partial<AccountParts>,
): NewChange {
  return { record: "account", kind, by: author, before, after: account };
}

function toAccount(account: WrittenAccount): Account {
  return Object.fromEntries(
    columns.map((column) => [column, account[column]]),
  ) as Account;
}

export function toAccountRecord(
  { updatedAt, ...account }: WrittenAccount,
  parts: Partial<AccountParts> = {},
): AccountRecord {
  return {
    ...account,
    ...parts,
    updatedAt: updatedAt.toISOString(),
  };
}

function sameFields(account: Account, input: AccountInput) {
  return (Object.keys(input) as (keyof AccountInput)[]).every(
    (field) => account[field] === input[field],
  );
}

export const accountDataContext = createContext<AccountData>();

/** `MemberAskers`' `askerFor`; its `asker` is `fgaContext`'s. */
export const askerForContext = createContext<MemberAskers["askerFor"]>();
