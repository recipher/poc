import {
  contains,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
} from "@poc/db";
import type { LegalEntityEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";

/** An Account as Entities' Copy holds it, for Belongs to. */
export interface AccountListing {
  id: string;
  name: string;
  archived: boolean;
}

/**
 * A Legal Entity as the pages show one: no audit columns. `belongsTo` is
 * the Account it belongs to, from Entities' Copy of Accounts, or `null` for
 * an Internal Legal Entity.
 */
export interface LegalEntity {
  id: string;
  legalName: string;
  country: Country;
  registrationNumber: string | null;
  archived: boolean;
  belongsTo: AccountListing | null;
}

/** A page of the Legal Entities list. */
export interface LegalEntitiesPage {
  /** At most a page's size of Legal Entities, by legal name and then id. */
  legalEntities: LegalEntity[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * Whom the list is filtered to: `internal` for the Internal Legal Entities,
 * or an Account's id. None is All.
 */
export type Owner = "internal" | (string & {});

/** What Entities' loaders read and its actions write, for one request's User. */
export interface EntitiesData {
  /**
   * Page `page` (1 by default) of the Legal Entities whose legal name or
   * registration number contains `query`, ignoring case (and spaces, in a
   * registration number), by legal name and then id, `size` (`pageSize` by
   * default) to a page. Every one for a blank query. Only those belonging to
   * `owner`, if given, whether or not its Account is Archived. Leaves
   * Archived Legal Entities out, or, with `archived`, lists only them. A page
   * past the end is the last.
   */
  searchLegalEntities(
    query: string,
    options?: {
      owner?: Owner;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<LegalEntitiesPage>;
  /** Entities' Copy of every Account, by name and then id, Archived ones too. */
  listAccounts(): Promise<AccountListing[]>;
  /**
   * The Legal Entity with `id`, Archived or not, or `undefined` if there's
   * none, a malformed `id` included.
   */
  findLegalEntity(id: string | undefined): Promise<LegalEntity | undefined>;
}

/** The request's Entities data, which the root middleware sets. */
export const entitiesDataContext = createContext<EntitiesData>();

/** A ULID, as every Legal Entity's id is. */
const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** The Legal Entities, each with the Copy of the Account it belongs to. */
function withAccounts(db: Kysely<DB>) {
  return db
    .selectFrom("legalEntities")
    .leftJoin("accountCopies", "accountCopies.id", "legalEntities.accountId");
}

/** A Legal Entity's columns, as the pages show them. */
function selectShown<Q extends ReturnType<typeof withAccounts>>(query: Q) {
  return query.select([
    "legalEntities.id",
    "legalEntities.legalName",
    "legalEntities.country",
    "legalEntities.registrationNumber",
    "legalEntities.archived",
    "legalEntities.accountId",
    "accountCopies.name as accountName",
    "accountCopies.archived as accountArchived",
  ]);
}

/** A row `selectShown` read, as the pages show it. */
function shown(row: {
  id: string;
  legalName: string;
  country: string;
  registrationNumber: string | null;
  archived: boolean;
  accountId: string | null;
  accountName: string | null;
  accountArchived: boolean | null;
}): LegalEntity {
  const { accountId, accountName, accountArchived, country, ...rest } = row;
  return {
    ...rest,
    country: country as Country,
    belongsTo:
      accountId === null
        ? null
        : {
            id: accountId,
            // An Account the Copy hasn't heard of yet shows by its id.
            name: accountName ?? accountId,
            archived: accountArchived ?? false,
          },
  };
}

/**
 * Entities' data, read and written as `user`, whom writes record as their
 * Author (`authorOf`: only their id, name and email). Writes announce their
 * Events through `publisher`.
 */
export function createEntitiesData(
  db: Kysely<DB>,
  // Only the writes use these, and they come with adding, editing,
  // Archiving and announcing Legal Entities.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- see above
  user: Author,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- see above
  publisher: Publisher<LegalEntityEvent>,
): EntitiesData {
  return {
    async searchLegalEntities(
      query,
      { owner, archived = false, page = 1, size = pageSize } = {},
    ) {
      const pattern = contains(query);
      const spaceless = contains(query.replace(/\s+/g, ""));
      const matching = withAccounts(db)
        .where("legalEntities.archived", "=", archived)
        .$if(owner === "internal", (qb) =>
          qb.where("legalEntities.accountId", "is", null),
        )
        .$if(owner !== undefined && owner !== "internal", (qb) =>
          qb.where("legalEntities.accountId", "=", owner!),
        )
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("legalEntities.legalName", "ilike", pattern!),
              eb("legalEntities.registrationNumber", "ilike", pattern!),
              ...(spaceless === undefined
                ? []
                : [
                    eb(
                      sql<string>`replace(legal_entities.registration_number, ' ', '')`,
                      "ilike",
                      spaceless,
                    ),
                  ]),
            ]),
          ),
        );
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shownAt = shownPage(page, pages);
      const rows = await selectShown(matching)
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .limit(size)
        .offset(offsetOf(shownAt, size))
        .execute();
      return { legalEntities: rows.map(shown), page: shownAt, pages };
    },

    async listAccounts() {
      return db
        .selectFrom("accountCopies")
        .select(["id", "name", "archived"])
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async findLegalEntity(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      const row = await selectShown(withAccounts(db))
        .where("legalEntities.id", "=", id)
        .executeTakeFirst();
      return row && shown(row);
    },
  };
}
