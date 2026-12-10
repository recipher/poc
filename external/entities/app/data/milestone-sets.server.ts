import { contains, offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import { readHistory, type RecordChangesPage } from "@poc/history";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  MilestoneSet,
  MilestoneSetKind,
  MilestoneSetWithVersion,
} from "../lib/milestone-sets.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { ulid } from "../lib/ulid.ts";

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
 * Entities' Milestone sets. `createEntitiesData` gives them with the rest
 * of Entities' data.
 */
export function createMilestoneSetsData(db: Kysely<DB>): MilestoneSetsData {
  /** The Milestone sets, each with its latest version's number. */
  const milestoneSets = () =>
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

  const setColumns = [
    "milestoneSets.id",
    "milestoneSets.name",
    "milestoneSets.frequency",
    "milestoneSets.kind",
    "milestoneSets.isDefault",
    "milestoneSets.archived",
    "latest.latestVersion",
  ] as const;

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
  };
}
