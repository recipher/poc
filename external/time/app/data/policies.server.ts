import { newId, type Author, type Result } from "@poc/db";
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
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type {
  Family,
  LeaveYear,
  PolicyEntry,
  Type,
  TypeSettings,
} from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";

/** A refusal because `holder`, Archived or not, already has the name. */
export interface NameTaken {
  ok: false;
  failure: "nameTaken";
  holder: { name: string; archived: boolean };
}

/** What adding a Type did: added it, or refused a name already taken. */
export type AddTypeResult = Result<Type> | NameTaken;

/**
 * What renaming a Type did: renamed it, or refused it because there's none
 * with its id (`notFound`) or another Type has the name.
 */
export type RenameTypeResult = Result<Type, "notFound"> | NameTaken;

/** What Archiving or restoring a Type did. */
export type ArchiveTypeResult = Result<Type, "notFound">;

/**
 * What setting or clearing a Type in a Policy did: gave the Policy as it is
 * now, or refused it because there's no such Policy (`notFound`), no such
 * Type (`typeNotFound`), or the Type is Archived (`typeArchived`), which no
 * Policy newly sets.
 */
export type SetPolicyTypeResult = Result<
  Policy,
  "notFound" | "typeNotFound" | "typeArchived"
>;

/**
 * What setting a Policy's Leave year did: gave the Policy as it is now, or
 * refused it because there's no such Policy (`notFound`), or because it
 * would leave the Default Policy without one (`leaveYearRequired`).
 */
export type SetLeaveYearResult = Result<
  Policy,
  "notFound" | "leaveYearRequired"
>;

/** A Policy as its page shows it: its Leave year and the Types it sets. */
export interface Policy {
  id: string;
  version: number;
  /** When its Leave year starts, or `null` to leave it to the layer above. */
  leaveYear: LeaveYear | null;
  /** What it says of each Type it sets or withdraws, by the Type's id. */
  entries: Record<string, PolicyEntry>;
}

/** What Time's Policies pages read and write of its Types and Policies. */
export interface PoliciesData {
  /**
   * Every Type, Archived ones included, Leave before Absence, then by name
   * ignoring case.
   */
  listTypes(): Promise<Type[]>;
  /** The Default Policy, which always exists. */
  defaultPolicy(): Promise<Policy>;
  /**
   * Adds a Type with a new id, by the User, with its Added Change. It's
   * offered by no Policy until one sets it. Refused if another Type,
   * Archived or not, has its name, ignoring case: the unique index decides,
   * so of two added at once, the second is refused.
   */
  addType(input: { name: string; family: Family }): Promise<AddTypeResult>;
  /**
   * Renames the Type with `id`, by the User, with an Edited Change of its
   * name. The same name writes nothing. Refused, as adding is, for a name
   * another Type has. Its Family never changes.
   */
  renameType(id: string, name: string): Promise<RenameTypeResult>;
  /**
   * Archives or restores the Type with `id`, as `archived` says, by the
   * User, with its Archived or Restored Change. Policies keep what they say
   * of it, for when it's restored. One already as asked writes nothing.
   */
  setTypeArchived(id: string, archived: boolean): Promise<ArchiveTypeResult>;
  /**
   * Sets all of the Type with `typeId`'s settings in the Policy with
   * `policyId`, replacing any it had, by the User: one Edited Change on the
   * Policy, holding the Type's whole set keyed by its id, and the Policy a
   * version on. The settings it has already write nothing.
   */
  setPolicyType(
    policyId: string,
    typeId: string,
    settings: TypeSettings,
  ): Promise<SetPolicyTypeResult>;
  /**
   * Takes the Type with `typeId` out of the Policy with `policyId`, its row
   * deleted, by the User: one Edited Change on the Policy, the Type's field
   * becoming `null`, and the Policy a version on. A Type it doesn't list
   * writes nothing. In the Default, the Type is then offered nowhere it
   * isn't set below.
   */
  clearPolicyType(
    policyId: string,
    typeId: string,
  ): Promise<SetPolicyTypeResult>;
  /**
   * Sets when the Policy with `policyId`'s Leave year starts, or with
   * `null` leaves it to the layer above, by the User: one Edited Change on
   * the Policy, and the Policy a version on. The Default's is never unset.
   */
  setLeaveYear(
    policyId: string,
    leaveYear: LeaveYear | null,
  ): Promise<SetLeaveYearResult>;
}

/** Each route's `PoliciesData`, which the root middleware sets for the request. */
export const policiesDataContext = createContext<PoliciesData>();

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

/** The kind of Event each kind of Change to a Type is announced as. */
const typeEventKinds = {
  added: "added",
  edited: "changed",
  archived: "archived",
  restored: "restored",
} as const;

/** A `policy_types` row as the database gives it. */
interface PolicyTypeRow {
  typeId: string;
  withdrawn: boolean;
  approval: boolean | null;
  backdating: "none" | "days" | "unlimited" | null;
  backdatingDays: number | null;
  counts: boolean | null;
  allowance: string | null;
}

/** A Type's settings as its `policy_types` row stores them. */
function storedSettings({ approval, backdating, allowance }: TypeSettings) {
  return {
    withdrawn: false,
    approval,
    backdating: typeof backdating === "number" ? ("days" as const) : backdating,
    backdatingDays: typeof backdating === "number" ? backdating : null,
    counts: allowance !== null,
    allowance: allowance === null ? null : String(allowance),
  };
}

/** What a Policy says of a Type, from its `policy_types` row. */
function entryOf(row: PolicyTypeRow): PolicyEntry {
  if (row.withdrawn) return "withdrawn";
  return {
    approval: row.approval!,
    backdating:
      row.backdating === "days" ? row.backdatingDays! : row.backdating!,
    allowance: row.counts ? Number(row.allowance) : null,
  };
}

/**
 * What a Policy's Change holds of a Type it touched: `withdrawn`, the whole
 * set as `policy_types` keeps it, or `null` when it sets nothing.
 */
function changeValueOf(entry: PolicyEntry | undefined) {
  if (entry === undefined) return null;
  if (entry === "withdrawn") return "withdrawn";
  const { approval, backdating, backdatingDays, counts, allowance } =
    storedSettings(entry);
  return {
    approval,
    backdating,
    backdatingDays,
    counts,
    allowance: allowance === null ? null : Number(allowance),
  };
}

/** A Policy's row as a write locks and reads it. */
const policyColumns = [
  "id",
  "version",
  "country",
  "accountId",
  "leaveYearMonth",
  "leaveYearDay",
  "removed",
] as const;

type PolicyRow = {
  id: string;
  version: number;
  country: string | null;
  accountId: string | null;
  leaveYearMonth: number | null;
  leaveYearDay: number | null;
  removed: boolean;
};

/** The fields every Policy Change compares, beside the Types it touched. */
const policyChangeFields = ({
  id,
  version,
  country,
  accountId,
  leaveYearMonth,
  leaveYearDay,
  removed,
}: PolicyRow) => ({
  id,
  version,
  country,
  accountId,
  leaveYearMonth,
  leaveYearDay,
  removed,
});

/** Whether `error` is a clash on the unique index `index`. */
function isUniqueClash(error: unknown, index: string) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === index
  );
}

/**
 * Time's Types and Policies, read and written as `author`, whom writes
 * record as their Author. Each write to a Type adds its Event to the
 * outbox in its own transaction, and drains the outbox to `publisher` once
 * it commits (ADR 0044): an Event it can't publish stays for the next drain
 * or `TimeOutboxSweep`. Policies are never announced.
 */
export function createPoliciesData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): PoliciesData {
  const updatedBy = {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };

  /** The Policy with `id` as its page shows it, read in `trx`. */
  async function readPolicy(trx: Kysely<DB>, id: string): Promise<Policy> {
    const row = await trx
      .selectFrom("policies")
      .select(policyColumns)
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    const types = await trx
      .selectFrom("policyTypes")
      .selectAll()
      .where("policyId", "=", id)
      .execute();
    return {
      id: row.id,
      version: row.version,
      leaveYear:
        row.leaveYearMonth === null || row.leaveYearDay === null
          ? null
          : { day: row.leaveYearDay, month: row.leaveYearMonth },
      entries: Object.fromEntries(
        types.map((type) => [type.typeId, entryOf(type)]),
      ),
    };
  }

  /** The Policy with `id`'s row, locked until `trx` ends, or none. */
  const lockedPolicy = (trx: Transaction<DB>, id: string) =>
    ulid.test(id)
      ? trx
          .selectFrom("policies")
          .select(policyColumns)
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst()
      : Promise.resolve(undefined);

  /** What the Policy with `policyId` says of the Type with `typeId`, in `trx`. */
  const entryIn = async (
    trx: Transaction<DB>,
    policyId: string,
    typeId: string,
  ) => {
    const row = await trx
      .selectFrom("policyTypes")
      .selectAll()
      .where("policyId", "=", policyId)
      .where("typeId", "=", typeId)
      .executeTakeFirst();
    return row && entryOf(row);
  };

  /**
   * Bumps `current`'s version, by the User, and records one Edited Change
   * of it, from `before` to `after`, beside its own fields.
   */
  async function recordPolicyEdit(
    trx: Transaction<DB>,
    current: PolicyRow,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    set: { leaveYearMonth?: number | null; leaveYearDay?: number | null } = {},
  ) {
    const row = await trx
      .updateTable("policies")
      .set({ ...set, ...updatedBy })
      .where("id", "=", current.id)
      .returning(policyColumns)
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: "policy",
      kind: "edited",
      by: author,
      before: { ...policyChangeFields(current), ...before },
      after: { ...policyChangeFields(row), ...after },
    });
  }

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
      if (!isUniqueClash(error, "types_name_key")) throw error;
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
      return db
        .selectFrom("types")
        .select(typeColumns)
        .orderBy(sql`family = 'absence'`)
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async defaultPolicy() {
      const { id } = await db
        .selectFrom("policies")
        .select("id")
        .where("country", "is", null)
        .executeTakeFirstOrThrow();
      return readPolicy(db, id);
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

    async setTypeArchived(id, archived) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return announcingType(async (trx, record): Promise<ArchiveTypeResult> => {
        const current = await lockedType(trx, id);
        if (!current) return { ok: false, failure: "notFound" };
        if (current.archived === archived) {
          return { ok: true, value: typeOf(current) };
        }
        const row = await trx
          .updateTable("types")
          .set({ archived, ...updatedBy })
          .where("id", "=", id)
          .returning(writtenTypeColumns)
          .executeTakeFirstOrThrow();
        await record(archived ? "archived" : "restored", current, row);
        return { ok: true, value: typeOf(row) };
      });
    },

    setPolicyType(policyId, typeId, settings) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetPolicyTypeResult> => {
          const current = await lockedPolicy(trx, policyId);
          if (!current) return { ok: false, failure: "notFound" };
          // Share-locked, so an Archive waits for this write, and this for
          // an Archive.
          const type = ulid.test(typeId)
            ? await trx
                .selectFrom("types")
                .select("archived")
                .where("id", "=", typeId)
                .forShare()
                .executeTakeFirst()
            : undefined;
          if (!type) return { ok: false, failure: "typeNotFound" };
          if (type.archived) return { ok: false, failure: "typeArchived" };
          const was = changeValueOf(await entryIn(trx, policyId, typeId));
          const now = changeValueOf(settings);
          if (JSON.stringify(was) !== JSON.stringify(now)) {
            const stored = storedSettings(settings);
            await trx
              .insertInto("policyTypes")
              .values({ policyId, typeId, ...stored })
              .onConflict((oc) =>
                oc.columns(["policyId", "typeId"]).doUpdateSet(stored),
              )
              .execute();
            await recordPolicyEdit(
              trx,
              current,
              { [typeId]: was },
              { [typeId]: now },
            );
          }
          return { ok: true, value: await readPolicy(trx, policyId) };
        });
    },

    clearPolicyType(policyId, typeId) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetPolicyTypeResult> => {
          const current = await lockedPolicy(trx, policyId);
          if (!current) return { ok: false, failure: "notFound" };
          if (!ulid.test(typeId)) return { ok: false, failure: "typeNotFound" };
          const was = await entryIn(trx, policyId, typeId);
          if (was !== undefined) {
            await trx
              .deleteFrom("policyTypes")
              .where("policyId", "=", policyId)
              .where("typeId", "=", typeId)
              .execute();
            await recordPolicyEdit(
              trx,
              current,
              { [typeId]: changeValueOf(was) },
              { [typeId]: null },
            );
          }
          return { ok: true, value: await readPolicy(trx, policyId) };
        });
    },

    setLeaveYear(policyId, leaveYear) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetLeaveYearResult> => {
          const current = await lockedPolicy(trx, policyId);
          if (!current) return { ok: false, failure: "notFound" };
          if (leaveYear === null && current.country === null) {
            return { ok: false, failure: "leaveYearRequired" };
          }
          const set = {
            leaveYearMonth: leaveYear?.month ?? null,
            leaveYearDay: leaveYear?.day ?? null,
          };
          if (
            set.leaveYearMonth !== current.leaveYearMonth ||
            set.leaveYearDay !== current.leaveYearDay
          ) {
            await recordPolicyEdit(trx, current, {}, {}, set);
          }
          return { ok: true, value: await readPolicy(trx, policyId) };
        });
    },
  };
}
