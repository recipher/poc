import { contains, newId, type Author, type Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { LegalEntityUser } from "../lib/legal-entity-users.ts";
import type {
  OperationsTeam,
  OperationsTeamRefusal,
  TeamKind,
} from "../lib/operations-teams.ts";
import { ulid } from "../lib/ulid.ts";
import type { MemberOptions } from "./member-writes.server.ts";
import type {
  OperationsTeamEdit,
  OperationsTeamInput,
} from "./operations-team-input.server.ts";
import {
  createOperationsTeamMembersData,
  type OperationsTeamMembersData,
} from "./operations-team-members.server.ts";
import { pageOfMatches } from "./paging.server.ts";
import {
  announcingRecord,
  pickColumns,
  refuseNewChoice,
  refusingTakenName,
  setArchived,
  updatedBy,
  type NameTaken,
} from "./writes.server.ts";

/** A page of the Operations teams list. */
export interface OperationsTeamsPage {
  /** At most a page's size of Operations teams, by name, then id. */
  operationsTeams: OperationsTeam[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * What adding an Operations team did: added it, or refused it because
 * `holder` already has its name (`nameTaken`).
 */
export type AddOperationsTeamResult = Result<OperationsTeam> | NameTaken;

/**
 * What editing an Operations team did: saved it, or refused it because
 * there's none with its id (`notFound`), because it's Archived
 * (`archived`), because `input` names another Team kind (`fixedKind`), or
 * because `holder` already has its name (`nameTaken`).
 */
export type EditOperationsTeamResult =
  Result<OperationsTeam, "notFound" | "archived" | "fixedKind"> | NameTaken;

/**
 * What Archiving an Operations team did: Archived it, or refused it because
 * there's none with its id (`notFound`), or because it operates
 * `legalEntities` Legal Entities, Archived ones included
 * (`operatesLegalEntities`).
 */
export type ArchiveOperationsTeamResult =
  | Result<OperationsTeam, "notFound">
  | { ok: false; failure: "operatesLegalEntities"; legalEntities: number };

/**
 * What restoring an Operations team did: restored it, or refused it because
 * there's none with its id (`notFound`).
 */
export type RestoreOperationsTeamResult = Result<OperationsTeam, "notFound">;

/**
 * What Entities' loaders read and its actions write of its Operations
 * teams, for one request's User.
 */
export interface OperationsTeamsData extends OperationsTeamMembersData {
  /**
   * Page `page` (1 by default) of the Operations teams whose name contains
   * `query`, ignoring case, by name, then id, `size` (`pageSize` by default)
   * to a page. Every one for a blank query. Only those in `country`, and of
   * `kind`, if given. Leaves Archived ones out, or, with `archived`, lists
   * only them. A page past the end is the last.
   */
  searchOperationsTeams(
    query: string,
    options?: {
      country?: Country;
      kind?: TeamKind;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<OperationsTeamsPage>;
  /**
   * Every Operations team, Archived ones too, by name, ignoring case, then
   * id: for a picker, which offers the open ones and a record's current
   * one, and to name the ones a History records by id.
   */
  listOperationsTeams(): Promise<OperationsTeam[]>;
  /**
   * The Countries with an Operations team, Archived ones included, for the
   * list's Country filter.
   */
  listOperationsTeamCountries(): Promise<Country[]>;
  /**
   * The Operations team with `id`, Archived or not, or `undefined` if
   * there's none, a malformed `id` included.
   */
  findOperationsTeam(
    id: string | undefined,
  ): Promise<OperationsTeam | undefined>;
  /**
   * Adds an Operations team with a new id, by the User. It and its Added
   * Change, of its name, Team kind, Country and Region, commit together.
   * Refused if another Operations team, Archived or not, has its name,
   * ignoring case: the unique index decides, so of two added at once, the
   * second is refused.
   */
  addOperationsTeam(
    input: OperationsTeamInput,
  ): Promise<AddOperationsTeamResult>;
  /**
   * Saves the Operations team with `id`'s name, Country and Region as `input`
   * gives them, by the User, unless it's Archived. Its Team kind never
   * changes: one `input` gives is refused unless it's the team's. It and its
   * Edited Change, of only the fields that changed, commit together; a save
   * that changes nothing writes nothing. The last save wins: there's no
   * version check. Refused, as adding is, if another Operations team has its
   * name.
   */
  editOperationsTeam(
    id: string,
    input: OperationsTeamEdit,
  ): Promise<EditOperationsTeamResult>;
  /**
   * Page `page` (1 by default) of the History of the Operations team with
   * `id`, newest first, `size` (`pageSize` by default) to a page. A page
   * past the end is the last.
   */
  listOperationsTeamChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
  /**
   * The Legal Entities the Operations team with `id` operates now,
   * Archived ones included, by legal name, then id: its Used by tab, and
   * what its Archive and a change of its Country or Region count. None for
   * an unknown or malformed id.
   */
  listOperationsTeamUsedBy(id: string | undefined): Promise<LegalEntityUser[]>;
  /**
   * Archives the Operations team with `id`, by the User: it leaves the
   * list but still opens by its id, and no Legal Entity can newly choose it. It
   * and its Archived Change commit together. Refused while it operates any
   * Legal Entity, Archived or not, giving how many: its row is locked
   * first, and a Legal Entity's write that newly chooses it waits for the
   * lock, so of the two, whichever comes second sees the first. Archiving an
   * Archived one writes nothing. Its members stay, and can be removed, but
   * nobody can be added. An HR or Account team covers nothing meanwhile (ADR
   * 0123).
   */
  archiveOperationsTeam(id: string): Promise<ArchiveOperationsTeamResult>;
  /**
   * Restores the Archived Operations team with `id` to the list, by the
   * User, so a Legal Entity can newly choose it and it can be given members
   * again. It and its Restored Change commit together. It never clashes on
   * name, which an Archived one still holds. Restoring one that isn't
   * Archived writes nothing.
   */
  restoreOperationsTeam(id: string): Promise<RestoreOperationsTeamResult>;
}

/** An Operations team's columns, as the pages show them. */
export const operationsTeamColumns = [
  "id",
  "name",
  "kind",
  "country",
  "region",
  "archived",
] as const;

/**
 * The fields an Operations team's Changes hold, record kind
 * `operations-team`: its name, Team kind, Country, Region and Archived, beside the id
 * and version `addChange` keeps apart.
 */
export function operationsTeamChangeFields({
  id,
  version,
  name,
  kind,
  country,
  region,
  archived,
}: OperationsTeam & { version: number }) {
  return { id, version, name, kind, country, region, archived };
}

/**
 * Entities' Operations teams, read and written as `author`, whom writes
 * record as their Author. Each write that changes one announces it to
 * `publisher`, through the outbox (`announcingRecord`); the seed's, with
 * none, announce nothing. A team's tuples, its members' included, are
 * written to the `members` option's `writer`. `createEntitiesData` gives
 * them with the rest of Entities' data.
 */
export function createOperationsTeamsData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
  members: MemberOptions = { ownDomains: [] },
): OperationsTeamsData {
  const { writer } = members;
  /**
   * Runs `write`, refusing it as `nameTaken`, naming the holder, if another
   * Operations team has the name `input` gives, ignoring case.
   */
  const refusingTakenNameOf = <T>(
    input: Pick<OperationsTeamInput, "name">,
    write: () => Promise<T>,
  ) =>
    refusingTakenName("operations_teams_name_key", write, () =>
      db
        .selectFrom("operationsTeams")
        .select(["name", "archived"])
        .where(sql`lower(name)`, "=", sql`lower(${input.name})`)
        .executeTakeFirstOrThrow(),
    );

  /** Reads the Operations team with `id`, for `setArchived` to give. */
  const readTeam = (id: string) => (trx: Kysely<DB>) =>
    trx
      .selectFrom("operationsTeams")
      .select(operationsTeamColumns)
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  return {
    ...createOperationsTeamMembersData(db, author, publisher, members),

    async searchOperationsTeams(
      query,
      { country, kind, archived = false, page, size } = {},
    ) {
      const pattern = contains(query);
      const matching = db
        .selectFrom("operationsTeams")
        .where("archived", "=", archived)
        .$if(country !== undefined, (qb) => qb.where("country", "=", country!))
        .$if(kind !== undefined, (qb) => qb.where("kind", "=", kind!))
        .$if(pattern !== undefined, (qb) =>
          qb.where("name", "ilike", pattern!),
        );
      const { paged, limit, offset } = await pageOfMatches(matching, {
        page,
        size,
      });
      const operationsTeams = await matching
        .select(operationsTeamColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .limit(limit)
        .offset(offset)
        .execute();
      return { operationsTeams, page: paged.page, pages: paged.pages };
    },

    async listOperationsTeams() {
      return db
        .selectFrom("operationsTeams")
        .select(operationsTeamColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async listOperationsTeamCountries() {
      const rows = await db
        .selectFrom("operationsTeams")
        .select("country")
        .distinct()
        .execute();
      return rows.map(({ country }) => country);
    },

    async findOperationsTeam(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      return db
        .selectFrom("operationsTeams")
        .select(operationsTeamColumns)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async addOperationsTeam(input) {
      return refusingTakenNameOf(input, () =>
        announcingRecord(
          db,
          author,
          publisher,
          async (trx, announce) => {
            const row = await trx
              .insertInto("operationsTeams")
              .values({
                id: newId(),
                ...input,
                createdBy: author,
                updatedBy: author,
              })
              .returning([...operationsTeamColumns, "version"])
              .executeTakeFirstOrThrow();
            await addChange(trx, {
              record: "operations-team",
              kind: "added",
              by: author,
              before: null,
              after: operationsTeamChangeFields(row),
            });
            await announce("operationsTeams", "added", row.id, null);
            return {
              ok: true as const,
              value: pickColumns(row, operationsTeamColumns),
            };
          },
          { writer },
        ),
      );
    },

    async editOperationsTeam(id, { kind, ...input }) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return refusingTakenNameOf(input, () =>
        announcingRecord(
          db,
          author,
          publisher,
          async (trx, announce): Promise<EditOperationsTeamResult> => {
            const current = await trx
              .selectFrom("operationsTeams")
              .select([...operationsTeamColumns, "version"])
              .where("id", "=", id)
              // Locked, so an Archive waits for the save, and the save for it.
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { ok: false, failure: "notFound" };
            if (current.archived) return { ok: false, failure: "archived" };
            if (kind !== undefined && kind !== current.kind) {
              return { ok: false, failure: "fixedKind" };
            }
            if (
              current.name === input.name &&
              current.country === input.country &&
              current.region === input.region
            ) {
              return {
                ok: true,
                value: pickColumns(current, operationsTeamColumns),
              };
            }
            const row = await trx
              .updateTable("operationsTeams")
              .set({ ...input, ...updatedBy(author) })
              .where("id", "=", id)
              .returning([...operationsTeamColumns, "version"])
              .executeTakeFirstOrThrow();
            const before = await addChange(trx, {
              record: "operations-team",
              kind: "edited",
              by: author,
              before: operationsTeamChangeFields(current),
              after: operationsTeamChangeFields(row),
            });
            await announce("operationsTeams", "changed", id, before);
            return { ok: true, value: pickColumns(row, operationsTeamColumns) };
          },
          { writer },
        ),
      );
    },

    async listOperationsTeamChanges(id, { page, size } = {}) {
      return readHistory(db, {
        records: [{ record: "operations-team", id }],
        page,
        size,
      });
    },

    async listOperationsTeamUsedBy(id) {
      if (id === undefined || !ulid.test(id)) return [];
      return db
        .selectFrom("legalEntities")
        .select(["id", "legalName", "country", "archived"])
        .where("operationsTeamId", "=", id)
        .orderBy("legalName")
        .orderBy("id")
        .execute();
    },

    async archiveOperationsTeam(id) {
      return setArchived(db, author, "operationsTeams", id, {
        archived: true,
        publisher,
        writer,
        read: readTeam(id),
        refuse: async (trx) => {
          const { count } = await trx
            .selectFrom("legalEntities")
            .select((eb) => eb.fn.countAll<string>().as("count"))
            .where("operationsTeamId", "=", id)
            .executeTakeFirstOrThrow();
          return Number(count) > 0
            ? {
                ok: false as const,
                failure: "operatesLegalEntities" as const,
                legalEntities: Number(count),
              }
            : undefined;
        },
      });
    },

    async restoreOperationsTeam(id) {
      return setArchived(db, author, "operationsTeams", id, {
        archived: false,
        publisher,
        writer,
        read: readTeam(id),
      });
    },
  };
}

/**
 * The Operations team with `id` as a Party of a Legal Entity's Schedules:
 * its id, name, Country and Region. `undefined` for none, as a Legal
 * Entity from before Operations teams has.
 */
export function operationsTeamPartyOf(db: Kysely<DB>, id: string | null) {
  return id === null
    ? Promise.resolve(undefined)
    : db
        .selectFrom("operationsTeams")
        .select(["id", "name", "country", "region"])
        .where("id", "=", id)
        .executeTakeFirst();
}

/**
 * Why a write, in `trx`, can't give a Legal Entity the Operations team
 * `chosen` in place of its `current` one, as `refuseNewChoice` says: an
 * unknown one is `operationsTeamUnavailable`, an Archived one
 * `operationsTeamArchived`, and one that isn't a Payroll team
 * `operationsTeamNotPayroll`. It reads the team under a share lock, so an
 * Archive waits for the write, and the write for an Archive.
 */
export function refuseNewOperationsTeam(
  trx: Kysely<DB>,
  chosen: string,
  current: string | null = null,
): Promise<OperationsTeamRefusal | undefined> {
  return refuseNewChoice(chosen, current, {
    read: (id) =>
      trx
        .selectFrom("operationsTeams")
        .select(["archived", "kind"])
        .where("id", "=", id)
        .forShare()
        .executeTakeFirst(),
    unavailable: "operationsTeamUnavailable",
    refuse: ({ archived, kind }) =>
      archived
        ? "operationsTeamArchived"
        : kind === "payroll"
          ? undefined
          : "operationsTeamNotPayroll",
  });
}
