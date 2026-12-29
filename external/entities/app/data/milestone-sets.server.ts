import { contains, newId, type Author, type Result } from "@poc/db";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import {
  sql,
  type ExpressionBuilder,
  type Kysely,
  type Transaction,
} from "kysely";

import type { DB } from "../../db/types.ts";
import {
  milestoneErrors,
  type SubmittedMilestone,
} from "../lib/milestone-set-checks.ts";
import {
  compareMilestones,
  frequencyOfPool,
  partyKinds,
  poolOf,
  sameMilestones,
  type Milestone,
  type MilestoneSet,
  type MilestoneSetKind,
  type MilestoneSetPool,
  type MilestoneSetVersionMade,
  type MilestoneSetWithOneVersion,
  type MilestoneSetWithVersion,
} from "../lib/milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { ulid } from "../lib/ulid.ts";
import type { MilestoneSetInput } from "./milestone-set-input.server.ts";
import { pageOfMatches } from "./paging.server.ts";
import {
  inTransaction,
  refusingTakenName,
  updatedBy,
  type NameTaken,
} from "./writes.server.ts";

export interface MilestoneSetsPage {
  milestoneSets: MilestoneSet[];
  page: number;
  pages: number;
}

type MilestoneSetNameTaken = NameTaken;

export type AddMilestoneSetResult =
  Result<MilestoneSetWithVersion> | MilestoneSetNameTaken;

export type SaveMilestoneSetResult =
  | Result<MilestoneSetWithVersion, "notFound" | "archived">
  | MilestoneSetNameTaken;

export type RevertMilestoneSetResult =
  | { ok: true; value: MilestoneSetWithVersion; reverted: boolean }
  | { ok: false; failure: "notFound" | "archived" }
  | { ok: false; failure: "invalid"; reasons: string[] };

export type MilestoneSetSave = Pick<MilestoneSetInput, "name" | "milestones">;

export interface MilestoneSetsData {
  searchMilestoneSets(
    query: string,
    options?: {
      frequency?: MilestoneSetPool;
      kind?: MilestoneSetKind;
      archived?: boolean;
      page?: number;
      size?: number;
    },
  ): Promise<MilestoneSetsPage>;
  findMilestoneSet(
    id: string | undefined,
  ): Promise<MilestoneSetWithVersion | undefined>;
  addMilestoneSet(input: MilestoneSetInput): Promise<AddMilestoneSetResult>;
  saveMilestoneSet(
    id: string,
    input: MilestoneSetSave,
  ): Promise<SaveMilestoneSetResult>;
  listMilestoneSetChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
  makeMilestoneSetDefault(
    id: string,
  ): Promise<Result<MilestoneSet, "notFound" | "archived">>;
  archiveMilestoneSet(
    id: string,
  ): Promise<Result<MilestoneSet, "notFound" | "default">>;
  restoreMilestoneSet(id: string): Promise<Result<MilestoneSet, "notFound">>;
  listMilestoneSetVersions(id: string): Promise<MilestoneSetVersionMade[]>;
  findMilestoneSetVersion(
    id: string | undefined,
    version: string | undefined,
  ): Promise<MilestoneSetWithOneVersion | undefined>;
  revertMilestoneSet(
    id: string,
    version: string | undefined,
  ): Promise<RevertMilestoneSetResult>;
}

const ofFrequency =
  (frequency: PayFrequency | null) =>
  (eb: ExpressionBuilder<DB, "milestoneSets">) =>
    frequency === null
      ? eb("milestoneSets.frequency", "is", null)
      : eb("milestoneSets.frequency", "=", frequency);

const milestoneColumns = [
  "name",
  "side",
  "days",
  "role",
  ...partyKinds,
] as const;

const setColumns = [
  "milestoneSets.id",
  "milestoneSets.name",
  "milestoneSets.frequency",
  "milestoneSets.kind",
  "milestoneSets.isDefault",
  "milestoneSets.archived",
  "latest.latestVersion",
] as const;

const versionColumns = ["number", "madeAt", "madeBy", "revertedFrom"] as const;

const milestoneSets = (db: Kysely<DB>) =>
  db.selectFrom("milestoneSets").innerJoin(
    (eb) =>
      eb
        .selectFrom("milestoneSetVersions")
        .select((eb) => [
          "milestoneSetId",
          eb.fn.max("number").as("latestVersion"),
        ])
        .groupBy("milestoneSetId")
        .as("latest"),
    (join) => join.onRef("latest.milestoneSetId", "=", "milestoneSets.id"),
  );

const milestonesOf = (db: Kysely<DB>, id: string, number: number) =>
  db
    .selectFrom("milestones")
    .innerJoin(
      "milestoneSetVersions",
      "milestoneSetVersions.id",
      "milestones.versionId",
    )
    .select(milestoneColumns.map((column) => `milestones.${column}` as const))
    .where("milestoneSetVersions.milestoneSetId", "=", id)
    .where("milestoneSetVersions.number", "=", number)
    .orderBy("milestones.position")
    .execute();

/** The Milestone set with `id`, with its latest version, if there is one. */
async function findIn(
  db: Kysely<DB>,
  id: string,
): Promise<MilestoneSetWithVersion | undefined> {
  const set = await milestoneSets(db)
    .select(setColumns)
    .where("milestoneSets.id", "=", id)
    .executeTakeFirst();
  if (!set) return undefined;
  const milestones = await milestonesOf(db, id, set.latestVersion);
  return { ...set, version: { number: set.latestVersion, milestones } };
}

/**
 * A version's number as a link writes it, a whole number from 1 with no
 * leading zero, as Postgres's `integer` holds it, or `undefined`.
 */
function versionNumberOf(version: string | undefined) {
  if (version === undefined || !/^[1-9]\d{0,9}$/.test(version)) {
    return undefined;
  }
  const number = Number(version);
  return number <= 2 ** 31 - 1 ? number : undefined;
}

/**
 * What's wrong with a stored version's `milestones` by today's rules for a
 * set of `frequency` (`null` for the Off-cycle pool) and `kind`, as an edit's input check says it
 * (`milestoneErrors`), each as the Milestone's name and the message:
 * "Funding: Enter 0 to 7 days: no more than one weekly pay period". None
 * if they pass.
 */
function brokenRules(
  milestones: readonly Milestone[],
  frequency: PayFrequency | null,
  kind: MilestoneSetKind,
) {
  const errors = milestoneErrors(
    milestones.map((milestone, index): SubmittedMilestone => ({
      ...milestone,
      key: String(index),
      days: String(milestone.days),
      role: milestone.role ?? "none",
    })),
    poolOf(frequency),
    kind,
  );
  return Object.entries(errors).map(([field, message]) => {
    const index = Number(field.split(".")[1]);
    return `${milestones[index]!.name}: ${message}`;
  });
}

/** Version `number` of the set `id`, with the set, if there is one. */
async function findVersionIn(
  db: Kysely<DB>,
  id: string,
  number: number,
): Promise<MilestoneSetWithOneVersion | undefined> {
  const milestoneSet = await milestoneSets(db)
    .select(setColumns)
    .where("milestoneSets.id", "=", id)
    .executeTakeFirst();
  if (!milestoneSet) return undefined;
  const made = await db
    .selectFrom("milestoneSetVersions")
    .select(versionColumns)
    .where("milestoneSetId", "=", id)
    .where("number", "=", number)
    .executeTakeFirst();
  if (!made) return undefined;
  const milestones = await milestonesOf(db, id, number);
  return { milestoneSet, version: { ...made, milestones } };
}

/**
 * Entities' Milestone sets, read and written as `author`, whom writes
 * record as their Author. `createEntitiesData` gives them with the rest of
 * Entities' data.
 */
export function createMilestoneSetsData(
  db: Kysely<DB>,
  author: Author,
): MilestoneSetsData {
  const updatedByAuthor = updatedBy(author);

  /**
   * Runs `write`, refusing it as `nameTaken`, naming the holder, if it
   * clashes on `name` among the sets of the Pay frequency and kind
   * `sameAs` gives: the set's own, which never change.
   */
  function refusingTakenNameOf<T>(
    name: string,
    sameAs: () => Promise<Pick<MilestoneSet, "frequency" | "kind">>,
    write: () => Promise<T>,
  ): Promise<T | MilestoneSetNameTaken> {
    return refusingTakenName("milestone_sets_name_key", write, async () => {
      const { frequency, kind } = await sameAs();
      return db
        .selectFrom("milestoneSets")
        .select(["name", "archived"])
        .where(ofFrequency(frequency))
        .where("kind", "=", kind)
        .where(sql`lower(name)`, "=", sql`lower(${name})`)
        .executeTakeFirstOrThrow();
    });
  }

  /**
   * Adds version `number` of the set `id`, holding `milestones`, by the
   * User, reverted from version `revertedFrom`, if given.
   */
  async function addVersion(
    trx: Kysely<DB>,
    id: string,
    number: number,
    milestones: readonly Milestone[],
    revertedFrom?: number,
  ) {
    const versionId = newId();
    await trx
      .insertInto("milestoneSetVersions")
      .values({
        id: versionId,
        milestoneSetId: id,
        number,
        madeBy: author,
        revertedFrom,
      })
      .execute();
    await trx
      .insertInto("milestones")
      .values(
        milestones.map((milestone, position) => ({
          ...milestone,
          versionId,
          position,
        })),
      )
      .execute();
  }

  /** The Milestone set with `id`, as `trx` sees it after a write. */
  const milestoneSetIn = (trx: Transaction<DB>, id: string) =>
    milestoneSets(trx)
      .select(setColumns)
      .where("milestoneSets.id", "=", id)
      .executeTakeFirstOrThrow();

  /**
   * Sets whether the Milestone set `current` is its frequency and kind's
   * default, with its Edited Change, Default Yes or No.
   */
  async function setDefault(
    trx: Transaction<DB>,
    current: { id: string; version: number; isDefault: boolean },
    isDefault: boolean,
  ) {
    const row = await trx
      .updateTable("milestoneSets")
      .set({ isDefault, ...updatedByAuthor })
      .where("id", "=", current.id)
      .returning(["id", "version"])
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: "milestone-set",
      kind: "edited",
      by: author,
      before: {
        id: current.id,
        version: current.version,
        default: current.isDefault,
      },
      after: { ...row, default: isDefault },
    });
  }

  /**
   * Archives or restores the Milestone set with `id`, as `archived` says,
   * with its Archived or Restored Change, unless it already is. Refuses to
   * Archive its frequency and kind's default.
   */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<MilestoneSet, "notFound" | "default">> {
    if (!ulid.test(id)) return { ok: false, failure: "notFound" };
    return db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom("milestoneSets")
        .select(["id", "version", "archived", "isDefault"])
        .where("id", "=", id)
        // Locked, so Make default waits for the Archive, and it for that.
        .forUpdate()
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived !== archived) {
        if (current.isDefault) return { ok: false, failure: "default" };
        const row = await trx
          .updateTable("milestoneSets")
          .set({ archived, ...updatedByAuthor })
          .where("id", "=", id)
          .returning(["id", "version", "archived"])
          .executeTakeFirstOrThrow();
        await addChange(trx, {
          record: "milestone-set",
          kind: archived ? "archived" : "restored",
          by: author,
          before: { id, version: current.version, archived: current.archived },
          after: row,
        });
      }
      return { ok: true, value: await milestoneSetIn(trx, id) };
    });
  }

  return {
    async searchMilestoneSets(
      query,
      { frequency, kind, archived = false, page, size } = {},
    ) {
      const pattern = contains(query);
      const matching = milestoneSets(db)
        .where("milestoneSets.archived", "=", archived)
        .$if(frequency !== undefined, (qb) =>
          qb.where(ofFrequency(frequencyOfPool(frequency!))),
        )
        .$if(kind !== undefined, (qb) =>
          qb.where("milestoneSets.kind", "=", kind!),
        )
        .$if(pattern !== undefined, (qb) =>
          qb.where("milestoneSets.name", "ilike", pattern!),
        );
      const { paged, limit, offset } = await pageOfMatches(matching, {
        page,
        size,
      });
      const rows = await matching
        .select(setColumns)
        .orderBy(sql`lower(milestone_sets.name)`)
        .orderBy("milestoneSets.id")
        .limit(limit)
        .offset(offset)
        .execute();
      return { milestoneSets: rows, page: paged.page, pages: paged.pages };
    },

    async findMilestoneSet(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      return findIn(db, id);
    },

    async addMilestoneSet(input) {
      return refusingTakenNameOf(
        input.name,
        async () => input,
        () =>
          // In the seed's own transaction, should it add one.
          inTransaction(db, async (trx) => {
            const id = newId();
            const row = await trx
              .insertInto("milestoneSets")
              .values({
                id,
                name: input.name,
                frequency: input.frequency,
                kind: input.kind,
                createdBy: author,
                updatedBy: author,
              })
              .returning([
                "name",
                "frequency",
                "kind",
                "isDefault",
                "archived",
                "version",
              ])
              .executeTakeFirstOrThrow();
            await addVersion(trx, id, 1, input.milestones);
            await addChange(trx, {
              record: "milestone-set",
              kind: "added",
              by: author,
              before: null,
              after: {
                id,
                version: row.version,
                name: row.name,
                frequency: row.frequency,
                kind: row.kind,
                default: row.isDefault,
                archived: row.archived,
                milestones: input.milestones,
                milestoneSetVersion: 1,
              },
            });
            return { ok: true, value: (await findIn(trx, id))! };
          }),
      );
    },

    async saveMilestoneSet(id, input) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      const ownFrequencyAndKind = () =>
        db
          .selectFrom("milestoneSets")
          .select(["frequency", "kind"])
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
      return refusingTakenNameOf(input.name, ownFrequencyAndKind, () =>
        // The seed's transaction, when it saves the defaults' Milestones.
        inTransaction(db, async (trx): Promise<SaveMilestoneSetResult> => {
          const current = await trx
            .selectFrom("milestoneSets")
            .select(["name", "frequency", "kind", "archived", "version"])
            .where("id", "=", id)
            // Locked, so of two saves the second waits, then compares with
            // the version the first made.
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { ok: false, failure: "notFound" };
          if (current.archived) return { ok: false, failure: "archived" };
          const latest = (await findIn(trx, id))!;
          const milestonesChanged = !sameMilestones(
            latest.version.milestones,
            input.milestones,
          );
          if (current.name === input.name && !milestonesChanged) {
            return { ok: true, value: latest };
          }
          const saved = await trx
            .updateTable("milestoneSets")
            .set({ name: input.name, ...updatedByAuthor })
            .where("id", "=", id)
            .returning(["version"])
            .executeTakeFirstOrThrow();
          const number = latest.version.number + 1;
          const changed = milestonesChanged
            ? compareMilestones(latest.version.milestones, input.milestones)
            : undefined;
          if (changed) await addVersion(trx, id, number, input.milestones);
          await addChange(trx, {
            record: "milestone-set",
            kind: "edited",
            by: author,
            before: {
              name: current.name,
              ...(changed && {
                milestones: changed.before,
                milestoneSetVersion: latest.version.number,
              }),
            },
            after: {
              id,
              version: saved.version,
              name: input.name,
              ...(changed && {
                milestones: changed.after,
                milestoneSetVersion: number,
              }),
            },
          });
          return { ok: true, value: (await findIn(trx, id))! };
        }),
      );
    },

    async listMilestoneSetChanges(id, { page, size } = {}) {
      return readHistory(db, {
        records: [{ record: "milestone-set", id }],
        page,
        size,
      });
    },

    async makeMilestoneSetDefault(id) {
      if (!ulid.test(id)) return { ok: false, failure: "notFound" };
      return db.transaction().execute(async (trx) => {
        // A set's frequency and kind never change, so they're read unlocked.
        const set = await trx
          .selectFrom("milestoneSets")
          .select(["frequency", "kind"])
          .where("id", "=", id)
          .executeTakeFirst();
        if (!set) return { ok: false, failure: "notFound" };
        // Every set of its frequency and kind locked, in order, so two made
        // the default at once take turns, the second seeing the first's
        // default, and an Archive of either waits.
        const sets = await trx
          .selectFrom("milestoneSets")
          .select(["id", "version", "isDefault", "archived"])
          .where(ofFrequency(set.frequency))
          .where("kind", "=", set.kind)
          .orderBy("id")
          .forUpdate()
          .execute();
        const current = sets.find((each) => each.id === id)!;
        if (current.archived) return { ok: false, failure: "archived" };
        if (!current.isDefault) {
          // The old default unset first: never two at once.
          const old = sets.find((each) => each.isDefault);
          if (old) await setDefault(trx, old, false);
          await setDefault(trx, current, true);
        }
        return { ok: true, value: await milestoneSetIn(trx, id) };
      });
    },

    async archiveMilestoneSet(id) {
      return setArchived(id, true);
    },

    async restoreMilestoneSet(id) {
      // Restoring is never refused as the default: a default is never
      // Archived.
      return setArchived(id, false) as Promise<
        Result<MilestoneSet, "notFound">
      >;
    },

    async listMilestoneSetVersions(id) {
      if (!ulid.test(id)) return [];
      return db
        .selectFrom("milestoneSetVersions")
        .select(versionColumns)
        .where("milestoneSetId", "=", id)
        .orderBy("number", "desc")
        .execute();
    },

    async findMilestoneSetVersion(id, version) {
      const number = versionNumberOf(version);
      if (id === undefined || !ulid.test(id) || number === undefined) {
        return undefined;
      }
      return findVersionIn(db, id, number);
    },

    async revertMilestoneSet(id, version) {
      const number = versionNumberOf(version);
      if (!ulid.test(id) || number === undefined) {
        return { ok: false, failure: "notFound" };
      }
      return db
        .transaction()
        .execute(async (trx): Promise<RevertMilestoneSetResult> => {
          const current = await trx
            .selectFrom("milestoneSets")
            .select(["frequency", "kind", "archived"])
            .where("id", "=", id)
            // Locked, so a save or another revert waits, and this compares
            // with the version it made.
            .forUpdate()
            .executeTakeFirst();
          const old = current && (await findVersionIn(trx, id, number));
          if (!current || !old) return { ok: false, failure: "notFound" };
          if (current.archived) return { ok: false, failure: "archived" };
          const { milestones } = old.version;
          const latest = (await findIn(trx, id))!;
          if (sameMilestones(latest.version.milestones, milestones)) {
            return { ok: true, value: latest, reverted: false };
          }
          const reasons = brokenRules(
            milestones,
            current.frequency,
            current.kind,
          );
          if (reasons.length > 0) {
            return { ok: false, failure: "invalid", reasons };
          }
          const saved = await trx
            .updateTable("milestoneSets")
            .set(updatedByAuthor)
            .where("id", "=", id)
            .returning(["version"])
            .executeTakeFirstOrThrow();
          const made = latest.version.number + 1;
          await addVersion(trx, id, made, milestones, number);
          const changed = compareMilestones(
            latest.version.milestones,
            milestones,
          );
          await addChange(trx, {
            record: "milestone-set",
            kind: "edited",
            by: author,
            reason: `Reverted to version ${number}`,
            before: {
              milestones: changed.before,
              milestoneSetVersion: latest.version.number,
            },
            after: {
              id,
              version: saved.version,
              milestones: changed.after,
              milestoneSetVersion: made,
            },
          });
          return { ok: true, value: (await findIn(trx, id))!, reverted: true };
        });
    },
  };
}
