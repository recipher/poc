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
import {
  inTransaction,
  refusingTakenName,
  updatedBy,
  type NameTaken,
} from "./writes.server.ts";

/** A page of the Milestone sets list. */
export interface MilestoneSetsPage {
  /** At most a page's size of Milestone sets, by name and then id. */
  milestoneSets: MilestoneSet[];
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages the list fills: at least 1, even when it's empty. */
  pages: number;
}

/**
 * A refusal because another Milestone set, Archived or not, already holds
 * the name among the sets of its Pay frequency and kind, ignoring case.
 */
type MilestoneSetNameTaken = NameTaken;

/**
 * What adding a Milestone set did: added it, or refused it because
 * `holder` already has its name in its Pay frequency and kind
 * (`nameTaken`).
 */
export type AddMilestoneSetResult =
  Result<MilestoneSetWithVersion> | MilestoneSetNameTaken;

/**
 * What saving a Milestone set did: saved it, or refused it because there's
 * none with its id (`notFound`), because it's Archived (`archived`), or
 * because `holder` already has its name (`nameTaken`).
 */
export type SaveMilestoneSetResult =
  | Result<MilestoneSetWithVersion, "notFound" | "archived">
  | MilestoneSetNameTaken;

/**
 * What reverting a Milestone set did: reverted it, or not (`reverted`
 * false) as its latest version already had the version's Milestones, or
 * refused it because there's no such set or version (`notFound`), because
 * it's Archived (`archived`), or because the version fails today's rules
 * (`invalid`), each of `reasons` naming a Milestone and what's wrong with
 * it.
 */
export type RevertMilestoneSetResult =
  | { ok: true; value: MilestoneSetWithVersion; reverted: boolean }
  | { ok: false; failure: "notFound" | "archived" }
  | { ok: false; failure: "invalid"; reasons: string[] };

/** What saving a Milestone set changes: its name and its Milestones. */
export type MilestoneSetSave = Pick<MilestoneSetInput, "name" | "milestones">;

/**
 * What Entities' loaders read and its actions write of its Milestone sets,
 * for one request's User. Milestone sets announce no Events.
 */
export interface MilestoneSetsData {
  /**
   * Page `page` (1 by default) of the Milestone sets whose name contains
   * `query`, ignoring case, by name and then id, `size` (`pageSize` by
   * default) to a page. Every one for a blank query. Only those of the
   * pool `frequency` (a Pay frequency, or `off-cycle` for the Off-cycle
   * milestone sets), and of `kind`, if given. Leaves Archived ones out, or, with
   * `archived`, lists only them. A page past the end is the last.
   */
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
  /**
   * The Milestone set with `id`, Archived or not, with its latest version's
   * Milestones in order, or `undefined` if there's none, a malformed `id`
   * included.
   */
  findMilestoneSet(
    id: string | undefined,
  ): Promise<MilestoneSetWithVersion | undefined>;
  /**
   * Adds a Milestone set with a new id, by the User, not the default: it,
   * its version 1, holding `input`'s Milestones, made by the User, and its
   * Added Change, of its name, Pay frequency, kind, Default, Archived and
   * Milestones, naming version 1, commit together. Refused if another set
   * of its Pay frequency and kind, Archived or not, has its name, ignoring
   * case: the unique index decides, so of two added at once, the second is
   * refused.
   */
  addMilestoneSet(input: MilestoneSetInput): Promise<AddMilestoneSetResult>;
  /**
   * Saves the Milestone set with `id`'s name and Milestones as `input`
   * gives them, by the User, unless it's Archived, its row locked first.
   * Only Milestones that differ from its latest version's make a new
   * version, the next number, holding the whole list (ADR 0052): a rename
   * alone makes none. Its Edited Change records only what changed: the
   * name, and the Milestones added, removed, moved or changed
   * (`compareMilestones`), naming the new version, if any. A save that
   * changes nothing writes nothing. The last save wins: there's no version
   * check. Refused, as adding is, if another set has its name. Joins the
   * transaction it's given, as the seed's (`inTransaction`).
   */
  saveMilestoneSet(
    id: string,
    input: MilestoneSetSave,
  ): Promise<SaveMilestoneSetResult>;
  /**
   * Page `page` (1 by default) of the History of the Milestone set with
   * `id`, newest first, `size` (`pageSize` by default) to a page. A page
   * past the end is the last.
   */
  listMilestoneSetChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
  /**
   * Makes the Milestone set with `id` its Pay frequency and kind's default,
   * taking the default from the set that had it in the same transaction,
   * so they always have exactly one, with an Edited Change on each, Default
   * Yes or No. Every Pay group following the default follows it at once.
   * Writes nothing for the default already; refuses an Archived set
   * (`archived`), or none with `id` (`notFound`).
   */
  makeMilestoneSetDefault(
    id: string,
  ): Promise<Result<MilestoneSet, "notFound" | "archived">>;
  /**
   * Archives the Milestone set with `id`, keeping its versions, and the Pay
   * groups that name it, with an Archived Change. Writes nothing for an
   * Archived set; refuses its frequency and kind's default (`default`), or
   * none with `id` (`notFound`).
   */
  archiveMilestoneSet(
    id: string,
  ): Promise<Result<MilestoneSet, "notFound" | "default">>;
  /**
   * Restores the Milestone set with `id`, with a Restored Change. It keeps
   * its name while Archived, so it never clashes. Writes nothing for an
   * open set; refuses none with `id` (`notFound`).
   */
  restoreMilestoneSet(id: string): Promise<Result<MilestoneSet, "notFound">>;
  /**
   * Every version of the Milestone set with `id`, newest first: when and
   * by whom each was made, and the version a revert copied, if it was one.
   * None for an unknown or malformed `id`.
   */
  listMilestoneSetVersions(id: string): Promise<MilestoneSetVersionMade[]>;
  /**
   * Version `version` of the Milestone set with `id`, Archived or not, its
   * Milestones in order, with the set as it is now, or `undefined` if
   * there's none, a malformed `id` or `version` (not a whole number from 1,
   * as written in a link) included.
   */
  findMilestoneSetVersion(
    id: string | undefined,
    version: string | undefined,
  ): Promise<MilestoneSetWithOneVersion | undefined>;
  /**
   * Reverts the Milestone set with `id` to its version `version`, by the
   * User, its row locked first: a new latest version, the next number,
   * holding that version's Milestones and recording it as where they came
   * from, never removing the versions after it (ADR 0052). Its Edited
   * Change gives the reason "Reverted to version N" and records, as a save
   * does, the Milestones it changed and the version it made. Writes nothing
   * when the version's Milestones match the latest's. Refused if the
   * version fails today's rules for the set's Pay frequency and kind
   * (`invalid`, with the `reasons`), if the set is Archived (`archived`),
   * or if there's no such set or version (`notFound`).
   */
  revertMilestoneSet(
    id: string,
    version: string | undefined,
  ): Promise<RevertMilestoneSetResult>;
}

/**
 * Whether a `milestone_sets` row has the Pay frequency `frequency`: `null`
 * matches the Off-cycle pool, whose sets have none.
 */
const ofFrequency =
  (frequency: PayFrequency | null) =>
  (eb: ExpressionBuilder<DB, "milestoneSets">) =>
    frequency === null
      ? eb("milestoneSets.frequency", "is", null)
      : eb("milestoneSets.frequency", "=", frequency);

/** A Milestone's columns, as a version holds it, in order. */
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

/** A version's own columns: its number, and when, by whom and from what. */
const versionColumns = ["number", "madeAt", "madeBy", "revertedFrom"] as const;

/** The Milestone sets, each with its latest version's number. */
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

/** The Milestones of the set `id`'s version `number`, in order. */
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
      { frequency, kind, archived = false, page = 1, size = pageSize } = {},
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
      // Counted first, so a page past the end can show the last instead.
      const { count } = await matching
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow();
      const pages = pagesOf(Number(count), size);
      const shownAt = shownPage(page, pages);
      const rows = await matching
        .select(setColumns)
        .orderBy(sql`lower(milestone_sets.name)`)
        .orderBy("milestoneSets.id")
        .limit(size)
        .offset(offsetOf(shownAt, size))
        .execute();
      return { milestoneSets: rows, page: shownAt, pages };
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
