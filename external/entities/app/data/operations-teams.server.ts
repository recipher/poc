import { newId, type Author, type Result } from "@poc/db";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { OperationsTeam } from "../lib/operations-teams.ts";
import { ulid } from "../lib/ulid.ts";
import type { OperationsTeamInput } from "./operations-team-input.server.ts";
import { isUniqueClash, updatedBy } from "./writes.server.ts";

/**
 * The Operations team, Archived or not, already holding a name, which no
 * other may hold, ignoring case.
 */
export interface OperationsTeamNameHolder {
  name: string;
  archived: boolean;
}

/** A refusal because `holder` already has the name. */
interface NameTaken {
  ok: false;
  failure: "nameTaken";
  holder: OperationsTeamNameHolder;
}

/**
 * What adding an Operations team did: added it, or refused it because
 * `holder` already has its name (`nameTaken`).
 */
export type AddOperationsTeamResult = Result<OperationsTeam> | NameTaken;

/**
 * What editing an Operations team did: saved it, or refused it because
 * there's none with its id (`notFound`), or because `holder` already has
 * its name (`nameTaken`).
 */
export type EditOperationsTeamResult =
  Result<OperationsTeam, "notFound"> | NameTaken;

/**
 * What Entities' loaders read and its actions write of its Operations
 * teams, for one request's User. Operations teams announce no Events.
 */
export interface OperationsTeamsData {
  /**
   * Every Operations team, Archived ones too, by name, ignoring case, then
   * id.
   */
  listOperationsTeams(): Promise<OperationsTeam[]>;
  /**
   * The Operations team with `id`, Archived or not, or `undefined` if
   * there's none, a malformed `id` included.
   */
  findOperationsTeam(
    id: string | undefined,
  ): Promise<OperationsTeam | undefined>;
  /**
   * Adds an Operations team with a new id, by the User. It and its Added
   * Change, of its name, Country and Region, commit together. Refused if
   * another Operations team, Archived or not, has its name, ignoring case:
   * the unique index decides, so of two added at once, the second is
   * refused.
   */
  addOperationsTeam(
    input: OperationsTeamInput,
  ): Promise<AddOperationsTeamResult>;
  /**
   * Saves the Operations team with `id`'s name, Country and Region as
   * `input` gives them, by the User. It and its Edited Change, of only the
   * fields that changed, commit together; a save that changes nothing
   * writes nothing. The last save wins: there's no version check. Refused,
   * as adding is, if another Operations team has its name.
   */
  editOperationsTeam(
    id: string,
    input: OperationsTeamInput,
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
}

/** An Operations team's columns, as the pages show them. */
export const operationsTeamColumns = [
  "id",
  "name",
  "country",
  "region",
  "archived",
] as const;

/**
 * The fields an Operations team's Changes hold, record kind
 * `operations-team`: its name, Country, Region and Archived, beside the id
 * and version `addChange` keeps apart.
 */
export function operationsTeamChangeFields({
  id,
  version,
  name,
  country,
  region,
  archived,
}: OperationsTeam & { version: number }) {
  return { id, version, name, country, region, archived };
}

/**
 * Entities' Operations teams, read and written as `author`, whom writes
 * record as their Author. `createEntitiesData` gives them with the rest of
 * Entities' data.
 */
export function createOperationsTeamsData(
  db: Kysely<DB>,
  author: Author,
): OperationsTeamsData {
  /**
   * Runs `write`, refusing it as `nameTaken`, naming the holder, if it
   * clashes on the name `input` gives.
   */
  async function refusingTakenName<T>(
    input: OperationsTeamInput,
    write: () => Promise<T>,
  ): Promise<T | NameTaken> {
    try {
      return await write();
    } catch (error) {
      if (!isUniqueClash(error, "operations_teams_name_key")) throw error;
      return {
        ok: false,
        failure: "nameTaken",
        holder: await db
          .selectFrom("operationsTeams")
          .select(["name", "archived"])
          .where(sql`lower(name)`, "=", sql`lower(${input.name})`)
          .executeTakeFirstOrThrow(),
      };
    }
  }

  return {
    async listOperationsTeams() {
      return db
        .selectFrom("operationsTeams")
        .select(operationsTeamColumns)
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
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
      return refusingTakenName(input, () =>
        db.transaction().execute(async (trx) => {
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
          return { ok: true, value: operationsTeamOf(row) };
        }),
      );
    },

    async editOperationsTeam(id, input) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return refusingTakenName(input, () =>
        db
          .transaction()
          .execute(async (trx): Promise<EditOperationsTeamResult> => {
            const current = await trx
              .selectFrom("operationsTeams")
              .select([...operationsTeamColumns, "version"])
              .where("id", "=", id)
              .forUpdate()
              .executeTakeFirst();
            if (!current) return { ok: false, failure: "notFound" };
            if (
              current.name === input.name &&
              current.country === input.country &&
              current.region === input.region
            ) {
              return { ok: true, value: operationsTeamOf(current) };
            }
            const row = await trx
              .updateTable("operationsTeams")
              .set({ ...input, ...updatedBy(author) })
              .where("id", "=", id)
              .returning([...operationsTeamColumns, "version"])
              .executeTakeFirstOrThrow();
            await addChange(trx, {
              record: "operations-team",
              kind: "edited",
              by: author,
              before: operationsTeamChangeFields(current),
              after: operationsTeamChangeFields(row),
            });
            return { ok: true, value: operationsTeamOf(row) };
          }),
      );
    },

    async listOperationsTeamChanges(id, { page, size } = {}) {
      return readHistory(db, {
        records: [{ record: "operations-team", id }],
        page,
        size,
      });
    },
  };
}

/** An Operations team as the pages show it, from a row with more. */
function operationsTeamOf({
  id,
  name,
  country,
  region,
  archived,
}: OperationsTeam): OperationsTeam {
  return { id, name, country, region, archived };
}
