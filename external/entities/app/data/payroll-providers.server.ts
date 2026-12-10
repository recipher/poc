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
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  PayrollProvider,
  PayrollProviderKind,
} from "../lib/payroll-providers.ts";
import type { PayrollProviderInput } from "./payroll-provider-input.server.ts";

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
 * The Payroll provider, Archived or not, already holding a name in a
 * Country, which no other may hold, ignoring case.
 */
export interface PayrollProviderNameHolder {
  name: string;
  archived: boolean;
}

/**
 * What adding a Payroll provider did: added it, or refused it because
 * `holder` already has its name in its Country (`nameTaken`).
 */
export type AddPayrollProviderResult =
  | Result<PayrollProvider>
  | { ok: false; failure: "nameTaken"; holder: PayrollProviderNameHolder };

/**
 * What Entities' loaders read and its actions write of its Payroll
 * providers, for one request's User. Payroll providers announce no Events.
 */
export interface PayrollProvidersData {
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
   * Page `page` (1 by default) of the History of the Payroll provider with
   * `id`, newest first, `size` (`pageSize` by default) to a page. A page
   * past the end is the last.
   */
  listPayrollProviderChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
}

/** A ULID, as every Payroll provider's id is. */
const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** A Payroll provider's columns, as the pages show them. */
export const payrollProviderColumns = [
  "id",
  "name",
  "kind",
  "country",
  "archived",
] as const;

/**
 * The fields a Payroll provider's Changes hold, record kind
 * `payroll-provider`: its name, kind, Country and Archived, beside the id
 * and version `addChange` keeps apart.
 */
export function payrollProviderChangeFields({
  id,
  version,
  name,
  kind,
  country,
  archived,
}: PayrollProvider & { version: number }) {
  return { id, version, name, kind, country, archived };
}

/**
 * Entities' Payroll providers, read and written as `author`, whom writes
 * record as their Author. `createEntitiesData` gives them with the rest of
 * Entities' data.
 */
export function createPayrollProvidersData(
  db: Kysely<DB>,
  author: Author,
): PayrollProvidersData {
  return {
    async searchPayrollProviders(
      query,
      { country, kind, archived = false, page = 1, size = pageSize } = {},
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("payrollProviders")
        .where("archived", "=", archived)
        .$if(country !== undefined, (qb) =>
          qb.where("country", "=", country!),
        )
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
      try {
        return await db.transaction().execute(async (trx) => {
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
          const { id, name, kind, country, archived } = row;
          return { ok: true, value: { id, name, kind, country, archived } };
        });
      } catch (error) {
        if (!isNameClash(error)) throw error;
        return {
          ok: false,
          failure: "nameTaken",
          holder: await db
            .selectFrom("payrollProviders")
            .select(["name", "archived"])
            .where("country", "=", input.country)
            .where(sql`lower(name)`, "=", sql`lower(${input.name})`)
            .executeTakeFirstOrThrow(),
        };
      }
    },

    async listPayrollProviderChanges(id, { page, size } = {}) {
      return readHistory(db, {
        records: [{ record: "payroll-provider", id }],
        page,
        size,
      });
    },
  };
}

/**
 * Whether `error` is a clash on `payroll_providers_name_key`, the unique
 * index on a Payroll provider's Country and lowercased name.
 */
function isNameClash(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === "payroll_providers_name_key"
  );
}
