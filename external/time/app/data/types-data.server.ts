import { newId, type Author } from "@poc/db";
import {
  type TimeEvent,
  type TimeTypeEvent,
  type TimeTypeRecord,
  timeSource,
  timeTypeDetailTypes,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Type } from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import { violates } from "./constraints.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import type {
  ArchiveTypeResult,
  NameTaken,
  PoliciesData,
  RenameTypeResult,
} from "./policies-data.ts";
import { updatedByOf } from "./policy-rows.server.ts";
import { floatIntoRefusal, floatsInto } from "./policy-layers.server.ts";

/** A Type's columns, as the pages show them. */
const typeColumns = ["id", "name", "family", "archived"] as const;

/** A Type's columns, as a write gives them back and its Events carry them. */
export const writtenTypeColumns = [
  ...typeColumns,
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** A Type's row as a write gives it back. */
type WrittenType = Type & {
  version: number;
  updatedAt: Date;
  updatedBy: Author;
};

/** A Type as its Events carry it, whole, from its written row. */
export function typeRecordOf({
  id,
  name,
  family,
  archived,
  version,
  updatedAt,
  updatedBy,
}: WrittenType): TimeTypeRecord {
  return {
    id,
    name,
    family,
    archived,
    version,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
  };
}

/** A Type's fields its Changes hold. */
const typeChangeFields = ({
  id,
  name,
  family,
  archived,
  version,
}: WrittenType) => ({ id, name, family, archived, version });

/** Every Type on `db`, as `PoliciesData.listTypes` says. */
export const readTypes = (db: Kysely<DB>): Promise<Type[]> =>
  db
    .selectFrom("types")
    .select(typeColumns)
    .orderBy(sql`family = 'absence'`)
    .orderBy(sql`lower(name)`)
    .orderBy("id")
    .execute();

/** The kind of Event each kind of Change to a Type is announced as. */
const typeEventKinds = {
  added: "added",
  edited: "changed",
  archived: "archived",
  restored: "restored",
} as const;

/**
 * Time's Types, read and written as `author`. Each write adds its Event to
 * the outbox in its own transaction, and drains the outbox to `publisher`
 * once it commits (ADR 0044).
 */
export function createTypesData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): Pick<
  PoliciesData,
  "listTypes" | "addType" | "renameType" | "setTypeArchived"
> {
  const updatedBy = updatedByOf(author);

  /**
   * Runs `write`, refusing it as `nameTaken`, naming the holder, if another
   * Type has `name`, ignoring case.
   */
  async function refusingTakenName<T>(
    name: string,
    write: () => Promise<T>,
  ): Promise<T | NameTaken> {
    try {
      return await write();
    } catch (error) {
      if (!violates(error, "types_name_key")) throw error;
      const holder = await db
        .selectFrom("types")
        .select(["name", "archived"])
        .where(sql`lower(name)`, "=", sql`lower(${name})`)
        .executeTakeFirstOrThrow();
      return { ok: false, failure: "nameTaken", holder };
    }
  }

  /** The Type with `id`'s row, locked until `trx` ends, with its version. */
  const lockedType = (trx: Transaction<DB>, id: string) =>
    trx
      .selectFrom("types")
      .select(writtenTypeColumns)
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();

  /**
   * Runs `write` in one transaction, in which its `record` adds a Type's
   * Change to the History and its Event to the outbox, carrying the whole
   * Type and the Change's `before` (ADR 0044); then, if it recorded one,
   * drains the outbox to `publisher` once it commits (`drainAfterWrite`,
   * which never throws). A write that changes nothing, or is refused,
   * records nothing, and one that rolls back takes its Event with it.
   */
  async function announcingType<R>(
    write: (
      trx: Transaction<DB>,
      record: (
        kind: keyof typeof typeEventKinds,
        before: WrittenType | null,
        after: WrittenType,
      ) => Promise<void>,
    ) => Promise<R>,
  ): Promise<R> {
    let announced = false;
    const result = await db.transaction().execute((trx) =>
      write(trx, async (kind, before, after) => {
        const changed = await addChange(trx, {
          record: "type",
          kind,
          by: author,
          before: before && typeChangeFields(before),
          after: typeChangeFields(after),
        });
        await addToOutbox(trx, {
          source: timeSource,
          detailType: timeTypeDetailTypes[typeEventKinds[kind]],
          detail: {
            id: newId(),
            by: author,
            type: typeRecordOf(after),
            ...(changed && { before: changed }),
          },
        } satisfies TimeTypeEvent);
        announced = true;
      }),
    );
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  }

  const typeOf = ({ id, name, family, archived }: Type): Type => ({
    id,
    name,
    family,
    archived,
  });

  return {
    async listTypes() {
      return readTypes(db);
    },

    addType({ name, family }) {
      return refusingTakenName(name, () =>
        announcingType(async (trx, record) => {
          const row = await trx
            .insertInto("types")
            .values({
              id: newId(),
              name,
              family,
              createdBy: author,
              updatedBy: author,
            })
            .returning(writtenTypeColumns)
            .executeTakeFirstOrThrow();
          await record("added", null, row);
          return { ok: true as const, value: typeOf(row) };
        }),
      );
    },

    async renameType(id, name) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return refusingTakenName(name, () =>
        announcingType(async (trx, record): Promise<RenameTypeResult> => {
          const current = await lockedType(trx, id);
          if (!current) return { ok: false, failure: "notFound" };
          if (current.name === name) {
            return { ok: true, value: typeOf(current) };
          }
          const row = await trx
            .updateTable("types")
            .set({ name, ...updatedBy })
            .where("id", "=", id)
            .returning(writtenTypeColumns)
            .executeTakeFirstOrThrow();
          await record("edited", current, row);
          return { ok: true, value: typeOf(row) };
        }),
      );
    },

    async setTypeArchived(id, archived, today) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return announcingType(async (trx, record): Promise<ArchiveTypeResult> => {
        const current = await lockedType(trx, id);
        if (!current) return { ok: false, failure: "notFound" };
        if (current.archived === archived) {
          return { ok: true, value: typeOf(current) };
        }
        const refusal =
          archived &&
          (await floatIntoRefusal(
            trx,
            (await readPoliciesInUse(trx)).filter((policy) =>
              floatsInto(policy, id),
            ),
          ));
        if (refusal) return refusal;
        const row = await trx
          .updateTable("types")
          .set({
            archived,
            ...(!archived && today ? { restoredOn: today } : {}),
            ...updatedBy,
          })
          .where("id", "=", id)
          .returning(writtenTypeColumns)
          .executeTakeFirstOrThrow();
        await record(archived ? "archived" : "restored", current, row);
        return { ok: true, value: typeOf(row) };
      });
    },
  };
}
