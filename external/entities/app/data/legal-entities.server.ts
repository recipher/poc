import {
  authorOf,
  contains,
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
  type Result,
} from "@poc/db";
import type { LegalEntityEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange, readHistory, type ChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type {
  LegalEntityEdit,
  LegalEntityInput,
} from "./legal-entity-input.server.ts";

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

/**
 * The Legal Entity already holding a registration number in a Country,
 * which no other may hold.
 */
export interface RegistrationHolder {
  legalName: string;
  archived: boolean;
}

/**
 * What adding a Legal Entity did: added it, or refused it because the
 * Account it's to belong to is Archived (`accountArchived`) or unknown to
 * Entities' Copy (`accountUnavailable`), or because `holder` already has its
 * registration number in its Country (`registrationNumberTaken`).
 */
export type AddLegalEntityResult =
  | Result<LegalEntity, "accountArchived" | "accountUnavailable">
  | {
      ok: false;
      failure: "registrationNumberTaken";
      holder: RegistrationHolder;
    };

/**
 * What editing a Legal Entity did: saved it, or refused it because there's
 * none with its id (`notFound`), because it's Archived (`archived`), or
 * because `holder` already has its registration number in its Country
 * (`registrationNumberTaken`).
 */
export type EditLegalEntityResult =
  | Result<LegalEntity, "notFound" | "archived">
  | {
      ok: false;
      failure: "registrationNumberTaken";
      holder: RegistrationHolder;
    };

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
  /**
   * Adds a Legal Entity with a new id, by the User, belonging to whom
   * `input.belongsTo` says: `internal`, or an Account in Entities' Copy
   * that isn't Archived, checked as it's written. It and its Added Change,
   * which records whom it belongs to as the Account's id or `internal`,
   * commit together. Refused if another Legal Entity, Archived or not,
   * has its registration number in its Country, ignoring case and spaces:
   * the unique index decides, so of two added at once, the second is
   * refused.
   */
  addLegalEntity(input: LegalEntityInput): Promise<AddLegalEntityResult>;
  /**
   * Saves the Legal Entity with `id`'s legal name, Country and registration
   * number as `input` gives them, by the User, unless it's Archived. Whom it
   * belongs to never changes. It and its Edited Change, of only the fields
   * that changed, commit together; a save that changes nothing writes
   * nothing. The last save wins: there's no version check. Refused, as
   * adding is, if another Legal Entity, Archived or not, has its
   * registration number in its Country.
   */
  editLegalEntity(
    id: string,
    input: LegalEntityEdit,
  ): Promise<EditLegalEntityResult>;
  /**
   * Archives the Legal Entity with `id`, by the User: it leaves the list but
   * still opens by its id. Allowed whether or not the Account it belongs to
   * is Archived. Archiving an Archived one writes nothing and adds no Change;
   * otherwise it and its Archived Change commit together.
   */
  archiveLegalEntity(id: string): Promise<Result<LegalEntity, "notFound">>;
  /**
   * Restores the Archived Legal Entity with `id` to the list, by the User,
   * as `archiveLegalEntity` Archives one. It never clashes on registration
   * number, which an Archived one still holds.
   */
  restoreLegalEntity(id: string): Promise<Result<LegalEntity, "notFound">>;
  /**
   * Page `page` (1 by default) of the History of the Legal Entity with
   * `id`, newest first, `size` (`pageSize` by default) to a page. A page
   * past the end is the last.
   */
  listChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<ChangesPage>;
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
  user: Author,
  // Announcing Legal Entities through the outbox uses it, once it's built.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- see above
  publisher: Publisher<LegalEntityEvent>,
): EntitiesData {
  const author = authorOf(user);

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
      return findIn(db, id);
    },

    async addLegalEntity({ belongsTo, ...input }) {
      const accountId = belongsTo === "internal" ? null : belongsTo;
      try {
        return await db
          .transaction()
          .execute(async (trx): Promise<AddLegalEntityResult> => {
            if (accountId !== null) {
              const account = await trx
                .selectFrom("accountCopies")
                .select("archived")
                .where("id", "=", accountId)
                .executeTakeFirst();
              if (!account) {
                return { ok: false, failure: "accountUnavailable" };
              }
              if (account.archived) {
                return { ok: false, failure: "accountArchived" };
              }
            }
            const added = await trx
              .insertInto("legalEntities")
              .values({
                id: newId(),
                ...input,
                accountId,
                createdBy: JSON.stringify(author),
                updatedBy: JSON.stringify(author),
              })
              .returning([
                "id",
                "version",
                "legalName",
                "country",
                "registrationNumber",
                "archived",
              ])
              .executeTakeFirstOrThrow();
            await addChange(trx, {
              record: "legal-entity",
              kind: "added",
              by: author,
              before: null,
              after: { ...added, belongsTo },
            });
            return { ok: true, value: (await findIn(trx, added.id))! };
          });
      } catch (error) {
        if (!isRegistrationNumberTaken(error)) throw error;
        return {
          ok: false,
          failure: "registrationNumberTaken",
          holder: await registrationHolder(db, input),
        };
      }
    },

    async editLegalEntity(id, input) {
      try {
        return await db
          .transaction()
          .execute(async (trx): Promise<EditLegalEntityResult> => {
            const current = await trx
              .selectFrom("legalEntities")
              .select(editedColumns)
              .where("id", "=", id)
              // Locked, so an Archive waits for the save, and the save for it.
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { ok: false, failure: "notFound" };
            if (current.archived) return { ok: false, failure: "archived" };
            if (
              current.legalName === input.legalName &&
              current.country === input.country &&
              current.registrationNumber === input.registrationNumber
            ) {
              return { ok: true, value: (await findIn(trx, id))! };
            }
            const edited = await trx
              .updateTable("legalEntities")
              .set({
                ...input,
                updatedAt: sql<Date>`now()`,
                updatedBy: JSON.stringify(author),
                version: sql<number>`version + 1`,
              })
              .where("id", "=", id)
              .returning(editedColumns)
              .executeTakeFirstOrThrow();
            await addChange(trx, {
              record: "legal-entity",
              kind: "edited",
              by: author,
              before: current,
              after: edited,
            });
            return { ok: true, value: (await findIn(trx, id))! };
          });
      } catch (error) {
        if (!isRegistrationNumberTaken(error)) throw error;
        return {
          ok: false,
          failure: "registrationNumberTaken",
          holder: await registrationHolder(db, input, id),
        };
      }
    },

    async archiveLegalEntity(id) {
      return setArchived(id, true);
    },

    async restoreLegalEntity(id) {
      return setArchived(id, false);
    },

    async listChanges(id, { page, size } = {}) {
      return readHistory(db, { record: "legal-entity", id, page, size });
    },
  };

  /**
   * Archives or restores the Legal Entity with `id`, writing it and its
   * Change only if that changes it.
   */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<LegalEntity, "notFound">> {
    if (!ulid.test(id)) return { ok: false, failure: "notFound" };
    return db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("legalEntities")
        .select(["id", "version", "archived"])
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived !== archived) {
        const written = await trx
          .updateTable("legalEntities")
          .set({
            archived,
            updatedAt: sql<Date>`now()`,
            updatedBy: JSON.stringify(author),
            version: sql<number>`version + 1`,
          })
          .where("id", "=", id)
          .returning(["id", "version", "archived"])
          .executeTakeFirstOrThrow();
        await addChange(trx, {
          record: "legal-entity",
          kind: archived ? "archived" : "restored",
          by: author,
          before: current,
          after: written,
        });
      }
      return { ok: true, value: (await findIn(trx, id))! };
    });
  }
}

/** The columns an edit's Change compares, before and after. */
const editedColumns = [
  "id",
  "version",
  "legalName",
  "country",
  "registrationNumber",
  "archived",
] as const;

/** The Legal Entity with `id`, as the pages show it, read in `db`. */
async function findIn(db: Kysely<DB>, id: string) {
  const row = await selectShown(withAccounts(db))
    .where("legalEntities.id", "=", id)
    .executeTakeFirst();
  return row && shown(row);
}

/** A registration number as the unique index compares it. */
const comparable = (number: string) =>
  sql<string>`lower(replace(${number}, ' ', ''))`;

/**
 * The Legal Entity, Archived or not, holding the registration number in the
 * Country, ignoring case and spaces, as the unique index finds it: another
 * than `self`, the one being edited, if given.
 */
async function registrationHolder(
  db: Kysely<DB>,
  { country, registrationNumber }: LegalEntityEdit,
  self?: string,
): Promise<RegistrationHolder> {
  return db
    .selectFrom("legalEntities")
    .select(["legalName", "archived"])
    .where("country", "=", country)
    .$if(self !== undefined, (qb) => qb.where("id", "<>", self!))
    .where(
      sql<string>`lower(replace(registration_number, ' ', ''))`,
      "=",
      comparable(registrationNumber ?? ""),
    )
    .executeTakeFirstOrThrow();
}

/**
 * Whether `error` is a clash on `legal_entities_registration_number_key`,
 * the unique index on the Country and the registration number.
 */
function isRegistrationNumberTaken(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === "legal_entities_registration_number_key"
  );
}
