import { contains, newId, type Author, type Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { expressionBuilder, sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ManagedTeams } from "./legal-entity-access.server.ts";
import type { LegalEntityUser } from "../lib/legal-entity-users.ts";
import {
  operatesLegalEntities,
  type OperationsTeam,
  type OperationsTeamRefusal,
  type TeamKind,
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

export interface OperationsTeamsPage {
  operationsTeams: OperationsTeam[];
  page: number;
  pages: number;
}

export type AddOperationsTeamResult = Result<OperationsTeam> | NameTaken;

export type EditOperationsTeamResult =
  Result<OperationsTeam, "notFound" | "archived" | "fixedKind"> | NameTaken;

export type ArchiveOperationsTeamResult =
  | Result<OperationsTeam, "notFound">
  | { ok: false; failure: "operatesLegalEntities"; legalEntities: number };

export type RestoreOperationsTeamResult = Result<OperationsTeam, "notFound">;

export interface OperationsTeamsData extends OperationsTeamMembersData {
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
  listOperationsTeams(): Promise<OperationsTeam[]>;
  listOperationsTeamCountries(): Promise<Country[]>;
  findOperationsTeam(
    id: string | undefined,
  ): Promise<OperationsTeam | undefined>;
  addOperationsTeam(
    input: OperationsTeamInput,
  ): Promise<AddOperationsTeamResult>;
  editOperationsTeam(
    id: string,
    input: OperationsTeamEdit,
  ): Promise<EditOperationsTeamResult>;
  listOperationsTeamChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
  listOperationsTeamUsedBy(id: string | undefined): Promise<LegalEntityUser[]>;
  archiveOperationsTeam(id: string): Promise<ArchiveOperationsTeamResult>;
  restoreOperationsTeam(id: string): Promise<RestoreOperationsTeamResult>;
}

/**
 * Whether the outer query's `legal_entities` row is one that an Operations
 * team of `operationsTeamIds` operates now, so one its members manage (ADR
 * 0127).
 */
export function legalEntityOperatedBy(operationsTeamIds: readonly string[]) {
  const eb = expressionBuilder<DB, "legalEntities">();
  if (operationsTeamIds.length === 0) return eb.lit(false);
  return eb(
    "legalEntities.operationsTeamId",
    "=",
    sql<string>`any(${operationsTeamIds}::text[])`,
  );
}

/**
 * Whether the outer query's `legal_entities` row is one that whoever manages
 * those of `teams` manages: `mayManageAs`, in SQL.
 */
export function legalEntityManagedBy(teams: ManagedTeams) {
  return teams === "all"
    ? expressionBuilder<DB, "legalEntities">().lit(true)
    : legalEntityOperatedBy(teams);
}

export const operationsTeamColumns = [
  "id",
  "name",
  "kind",
  "country",
  "region",
  "archived",
] as const;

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

export function createOperationsTeamsData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
  members: MemberOptions = { ownDomains: [] },
): OperationsTeamsData {
  const { writer } = members;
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
        : operatesLegalEntities(kind)
          ? undefined
          : "operationsTeamNotPayroll",
  });
}
