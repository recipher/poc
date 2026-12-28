import {
  contains,
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
  type Result,
} from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  PayrollProvider,
  PayrollProviderKind,
} from "../lib/payroll-providers.ts";
import { todayInUk } from "../lib/uk-days.ts";
import { ulid } from "../lib/ulid.ts";
import type { MemberOptions } from "./member-writes.server.ts";
import {
  createOverseasBasisData,
  noOverseasBasis,
  overseasBasisIn,
  type OverseasBasisData,
} from "./overseas-basis.server.ts";
import type { PayrollProviderInput } from "./payroll-provider-input.server.ts";
import {
  createPayrollProviderMembersData,
  endPayrollProviderMemberships,
  membershipIn,
  type PayrollProviderMembersData,
} from "./payroll-provider-members.server.ts";
import {
  announcingRecord,
  pickColumns,
  refusingTakenName,
  setArchived,
  updatedBy,
  type NameTaken,
} from "./writes.server.ts";

/** A page of the Payroll providers list. */
export interface PayrollProvidersPage {
  /** At most a page's size of Payroll providers, by name, Country and id. */
  payrollProviders: PayrollProvider[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * What adding a Payroll provider did: added it, or refused it because
 * `holder` already has its name in its Country (`nameTaken`).
 */
export type AddPayrollProviderResult = Result<PayrollProvider> | NameTaken;

/**
 * What editing a Payroll provider did: saved it, or refused it because
 * there's none with its id (`notFound`), because it's Archived
 * (`archived`), because its kind can't change while it has `members`
 * members (`hasMembers`), or because `holder` already has its name in its
 * Country (`nameTaken`).
 */
export type EditPayrollProviderResult =
  | Result<PayrollProvider, "notFound" | "archived">
  | { ok: false; failure: "hasMembers"; members: number }
  | NameTaken;

/**
 * What Entities' loaders read and its actions write of its Payroll
 * providers, for one request's User.
 */
export interface PayrollProvidersData
  extends PayrollProviderMembersData, OverseasBasisData {
  /**
   * Page `page` (1 by default) of the Payroll providers whose name
   * contains `query`, ignoring case, by name, Country and then id, `size`
   * (`pageSize` by default) to a page. Every one for a blank query. Only
   * those in `country`, and of `kind`, if given. Leaves Archived ones out,
   * or, with `archived`, lists only them. A page past the end is the last.
   */
  searchPayrollProviders(
    query: string,
    options?: {
      country?: Country;
      kind?: PayrollProviderKind;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<PayrollProvidersPage>;
  /**
   * Every Payroll provider, Archived ones too, by name, ignoring case, then
   * Country and id: for a picker, which offers the open ones and a record's
   * current one, and to name the ones a History records by id.
   */
  listPayrollProviders(): Promise<PayrollProvider[]>;
  /**
   * The Countries with a Payroll provider, Archived ones included, for the
   * list's Country filter.
   */
  listPayrollProviderCountries(): Promise<Country[]>;
  /**
   * The Payroll provider with `id`, Archived or not, or `undefined` if
   * there's none, a malformed `id` included.
   */
  findPayrollProvider(
    id: string | undefined,
  ): Promise<PayrollProvider | undefined>;
  /**
   * Adds a Payroll provider with a new id, by the User. It and its Added
   * Change, of its name, kind and Country, commit together. Refused if
   * another Payroll provider, Archived or not, has its name in its Country,
   * ignoring case: the unique index decides, so of two added at once, the
   * second is refused.
   */
  addPayrollProvider(
    input: PayrollProviderInput,
  ): Promise<AddPayrollProviderResult>;
  /**
   * Saves the Payroll provider with `id`'s name, kind and Country as
   * `input` gives them, by the User, unless it's Archived. It and its
   * Edited Change, of only the fields that changed, commit together; a save
   * that changes nothing writes nothing. The last save wins: there's no
   * version check. Refused, as adding is, if another Payroll provider,
   * Archived or not, has its name in its Country. Its kind says which
   * domains its members must be at (ADR 0110), so that can't change while it
   * has members, and one made Internal keeps none of its own domains. A
   * new Country ends its Overseas basis, which was judged for the old one
   * (ADR 0118), in the same Change.
   */
  editPayrollProvider(
    id: string,
    input: PayrollProviderInput,
  ): Promise<EditPayrollProviderResult>;
  /**
   * Archives the Payroll provider with `id`, by the User: it leaves the
   * list but still opens by its id, and stays on whatever already uses it.
   * Allowed whether or not anything uses it. Archiving an Archived one
   * writes nothing and adds no Change; otherwise it and its Archived Change
   * commit together. Its members lose their access at once (ADR 0110), and
   * can be removed, but not added or renewed.
   */
  archivePayrollProvider(
    id: string,
  ): Promise<Result<PayrollProvider, "notFound">>;
  /**
   * Restores the Archived Payroll provider with `id` to the list, by the
   * User, as `archivePayrollProvider` Archives one. It never clashes on
   * name, which an Archived one still holds. Its members' access comes back,
   * but for a membership whose day has come, which ends first.
   */
  restorePayrollProvider(
    id: string,
  ): Promise<Result<PayrollProvider, "notFound">>;
  /**
   * Page `page` (1 by default) of the History of the Payroll provider with
   * `id`, newest first, `size` (`pageSize` by default) to a page. A page
   * past the end is the last.
   */
  listPayrollProviderChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
}

/** A Payroll provider's columns, as the pages show them. */
export const payrollProviderColumns = [
  "id",
  "name",
  "kind",
  "country",
  "region",
  "archived",
] as const;

/**
 * The fields a Payroll provider's Changes hold, record kind
 * `payroll-provider`: its name, kind, Country, Region and Archived, beside
 * the id and version `addChange` keeps apart.
 */
export function payrollProviderChangeFields({
  id,
  version,
  name,
  kind,
  country,
  region,
  archived,
}: PayrollProvider & { version: number }) {
  return { id, version, name, kind, country, region, archived };
}

/**
 * Entities' Payroll providers, read and written as `author`, whom writes
 * record as their Author. Each write that changes one announces it to
 * `publisher`, through the outbox (`announcingRecord`), and its tuples to
 * the `members` option's `writer`. `createEntitiesData` gives them with the
 * rest of Entities' data.
 */
export function createPayrollProvidersData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
  members: MemberOptions = { ownDomains: [] },
): PayrollProvidersData {
  const updatedByAuthor = updatedBy(author);
  const { writer, today = todayInUk } = members;

  /**
   * Runs `write`, refusing it as `nameTaken`, naming the holder, if another
   * Payroll provider has the name `input` gives in its Country, ignoring
   * case.
   */
  const refusingTakenNameOf = <T>(
    input: PayrollProviderInput,
    write: () => Promise<T>,
  ) =>
    refusingTakenName("payroll_providers_name_key", write, () =>
      db
        .selectFrom("payrollProviders")
        .select(["name", "archived"])
        .where("country", "=", input.country)
        .where(sql`lower(name)`, "=", sql`lower(${input.name})`)
        .executeTakeFirstOrThrow(),
    );

  return {
    ...createPayrollProviderMembersData(db, author, publisher, members),
    ...createOverseasBasisData(db, author, publisher, members),

    async searchPayrollProviders(
      query,
      { country, kind, archived = false, page = 1, size = pageSize } = {},
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("payrollProviders")
        .where("archived", "=", archived)
        .$if(country !== undefined, (qb) => qb.where("country", "=", country!))
        .$if(kind !== undefined, (qb) => qb.where("kind", "=", kind!))
        .$if(pattern !== undefined, (qb) =>
          qb.where("name", "ilike", pattern!),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shownAt = shownPage(page, pages);
      const payrollProviders = await matching
        .select(payrollProviderColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("country")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shownAt, size))
        .execute();
      return { payrollProviders, page: shownAt, pages };
    },

    async listPayrollProviders() {
      return db
        .selectFrom("payrollProviders")
        .select(payrollProviderColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("country")
        .orderBy("id")
        .execute();
    },

    async listPayrollProviderCountries() {
      const rows = await db
        .selectFrom("payrollProviders")
        .select("country")
        .distinct()
        .execute();
      return rows.map(({ country }) => country);
    },

    async findPayrollProvider(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      return db
        .selectFrom("payrollProviders")
        .select(payrollProviderColumns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async addPayrollProvider(input) {
      return refusingTakenNameOf(input, () =>
        announcingRecord(
          db,
          author,
          publisher,
          async (trx, announce) => {
            const row = await trx
              .insertInto("payrollProviders")
              .values({
                id: newId(),
                ...input,
                createdBy: author,
                updatedBy: author,
              })
              .returning([...payrollProviderColumns, "version"])
              .executeTakeFirstOrThrow();
            await addChange(trx, {
              record: "payroll-provider",
              kind: "added",
              by: author,
              before: null,
              after: payrollProviderChangeFields(row),
            });
            await announce("payrollProviders", "added", row.id, null);
            return {
              ok: true as const,
              value: pickColumns(row, payrollProviderColumns),
            };
          },
          { writer },
        ),
      );
    },

    async editPayrollProvider(id, input) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return refusingTakenNameOf(input, () =>
        announcingRecord(
          db,
          author,
          publisher,
          async (trx, announce): Promise<EditPayrollProviderResult> => {
            const current = await trx
              .selectFrom("payrollProviders")
              .select([...payrollProviderColumns, "version", "domains"])
              .where("id", "=", id)
              // Locked, so an Archive waits for the save, and the save for it.
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { ok: false, failure: "notFound" };
            if (current.archived) return { ok: false, failure: "archived" };
            if (
              current.name === input.name &&
              current.kind === input.kind &&
              current.country === input.country &&
              current.region === input.region
            ) {
              return {
                ok: true,
                value: pickColumns(current, payrollProviderColumns),
              };
            }
            if (current.kind !== input.kind) {
              const { members } = await membershipIn(trx, id);
              if (members.length > 0) {
                return {
                  ok: false,
                  failure: "hasMembers",
                  members: members.length,
                };
              }
            }
            const { overseasBasis } = await overseasBasisIn(trx, id);
            const moved = current.country !== input.country;
            const row = await trx
              .updateTable("payrollProviders")
              .set({
                ...input,
                ...(input.kind === "internal" && { domains: [] }),
                ...(moved && noOverseasBasis),
                ...updatedByAuthor,
              })
              .where("id", "=", id)
              .returning([...payrollProviderColumns, "version", "domains"])
              .executeTakeFirstOrThrow();
            const before = await addChange(trx, {
              record: "payroll-provider",
              kind: "edited",
              by: author,
              before: {
                ...payrollProviderChangeFields(current),
                domains: current.domains,
                overseasBasis,
              },
              after: {
                ...payrollProviderChangeFields(row),
                domains: row.domains,
                overseasBasis: moved ? null : overseasBasis,
              },
            });
            await announce("payrollProviders", "changed", id, before);
            return {
              ok: true,
              value: pickColumns(row, payrollProviderColumns),
            };
          },
        ),
      );
    },

    async listPayrollProviderChanges(id, { page, size } = {}) {
      return readHistory(db, {
        records: [{ record: "payroll-provider", id }],
        page,
        size,
      });
    },

    async archivePayrollProvider(id) {
      return setArchivedTo(id, true);
    },

    async restorePayrollProvider(id) {
      if (ulid.test(id)) {
        // The daily job may not have reached them yet.
        await endPayrollProviderMemberships(
          db,
          { publisher, writer },
          today(),
          id,
        );
      }
      return setArchivedTo(id, false);
    },
  };

  /**
   * Archives or restores the Payroll provider with `id`, as `archived`
   * says, with its Archived or Restored Change, unless it already is.
   */
  function setArchivedTo(id: string, archived: boolean) {
    return setArchived(db, author, "payrollProviders", id, {
      archived,
      publisher,
      writer,
      read: (trx) =>
        trx
          .selectFrom("payrollProviders")
          .select(payrollProviderColumns)
          .where("id", "=", id)
          .executeTakeFirstOrThrow(),
    });
  }
}
