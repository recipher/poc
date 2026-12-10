import {
  contains,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
  type Result,
} from "@poc/db";
import { addChange, readHistory, type RecordChangesPage } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  MilestoneSet,
  MilestoneSetKind,
  MilestoneSetWithVersion,
} from "../lib/milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { ulid } from "../lib/ulid.ts";
import { updatedBy } from "./writes.server.ts";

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
 * What Entities' loaders read and its actions write of its Milestone sets,
 * for one request's User. Milestone sets announce no Events.
 */
export interface MilestoneSetsData {
  /**
   * Page `page` (1 by default) of the Milestone sets whose name contains
   * `query`, ignoring case, by name and then id, `size` (`pageSize` by
   * default) to a page. Every one for a blank query. Only those of
   * `frequency`, and of `kind`, if given. Leaves Archived ones out, or, with
   * `archived`, lists only them. A page past the end is the last.
   */
  searchMilestoneSets(
    query: string,
    options?: {
      frequency?: PayFrequency;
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
}

/** A Milestone's columns, as a version holds it, in order. */
const milestoneColumns = [
  "name",
  "side",
  "days",
  "role",
  "legalEntity",
  "account",
  "payrollProvider",
] as const;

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
   * The Milestone sets, each with its latest version's number, as `from`,
   * the database or a transaction, sees them.
   */
  const milestoneSets = (from: Kysely<DB> = db) =>
    from.selectFrom("milestoneSets").innerJoin(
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

  const setColumns = [
    "milestoneSets.id",
    "milestoneSets.name",
    "milestoneSets.frequency",
    "milestoneSets.kind",
    "milestoneSets.isDefault",
    "milestoneSets.archived",
    "latest.latestVersion",
  ] as const;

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
      const matching = milestoneSets()
        .where("milestoneSets.archived", "=", archived)
        .$if(frequency !== undefined, (qb) =>
          qb.where("milestoneSets.frequency", "=", frequency!),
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
      const set = await milestoneSets()
        .select(setColumns)
        .where("milestoneSets.id", "=", id)
        .executeTakeFirst();
      if (!set) return undefined;
      const milestones = await db
        .selectFrom("milestones")
        .innerJoin(
          "milestoneSetVersions",
          "milestoneSetVersions.id",
          "milestones.versionId",
        )
        .select(
          milestoneColumns.map((column) => `milestones.${column}` as const),
        )
        .where("milestoneSetVersions.milestoneSetId", "=", id)
        .where("milestoneSetVersions.number", "=", set.latestVersion)
        .orderBy("milestones.position")
        .execute();
      return {
        ...set,
        version: { number: set.latestVersion, milestones },
      };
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
          .where("frequency", "=", set.frequency)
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
  };
}
