// A Pay group's Supplementary cycles (ADR 0089), in `supplementary_cycles`,
// and their History, record kind `supplementary-cycle`, read beside the
// Legal Entity's.
import { newId, type Author, type Result } from "@poc/db";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Selectable, type SqlBool } from "kysely";

import type { DB, SupplementaryCycles } from "../../db/types.ts";
import type { MilestoneSetKind } from "../lib/milestone-sets.ts";
import {
  milestoneSetKindOf,
  type MilestoneSetRefusal,
} from "../lib/pay-group-milestone-sets.ts";
import type { PayDateStructure, PayGroupStructure } from "../lib/pay-groups.ts";
import { supplementaryCycleKeyOf } from "../lib/schedules/schedule-keys.ts";
import type { SupplementaryCycle } from "../lib/supplementary-cycles.ts";
import { ulid } from "../lib/ulid.ts";

import { cycleNameHolderOf } from "./off-cycle-records.server.ts";
import {
  milestoneSetChangeValue,
  refuseNewMilestoneSet,
} from "./pay-group-milestone-sets.server.ts";
import {
  applyStructureChange,
  cycleStructureOf,
} from "./pay-group-structure.server.ts";
import {
  payDateRuleOf,
  payDateStructureColumnsOf,
} from "./pay-groups.server.ts";
import {
  discardEveryDraft,
  discardReasons,
  lockPayGroupSchedules,
  type PayGroupLockRefusal,
} from "./schedule-records.server.ts";
import {
  inTransaction,
  refusingTakenName,
  updatedBy,
  type NameHolder,
  type NameTaken,
} from "./writes.server.ts";

/** What an Administrator submits for a Supplementary cycle, parsed. */
export interface SupplementaryCycleInput extends PayDateStructure {
  name: string;
  milestoneSetId: string | null;
}

/**
 * A Supplementary cycle as the Supplementary cycles tab lists it: with the
 * Milestone set it uses, its own or the default it follows now, at its
 * name, `undefined` should it follow a default there's none of.
 */
export interface SupplementaryCycleListing extends SupplementaryCycle {
  milestoneSet: { id: string; name: string; archived: boolean } | undefined;
}

/**
 * What adding a Supplementary cycle did: added it, or refused it because
 * the Pay group is unknown or another Legal Entity's (`notFound`), it or
 * its Legal Entity is Archived, the Milestone set it names is refused
 * (`MilestoneSetRefusal`), or `holder`, another of the Pay group's
 * cycles, Archived or not, has its name, ignoring case.
 */
export type SaveSupplementaryCycleResult =
  | Result<SupplementaryCycle, PayGroupLockRefusal | MilestoneSetRefusal>
  | NameTaken<NameHolder>;

/**
 * What Archiving or Restoring a Supplementary cycle did: the cycle as it
 * is now, or a refusal because it, or its Pay group, is unknown or another
 * Legal Entity's (`notFound`), or its Pay group or Legal Entity is
 * Archived.
 */
export type ArchiveSupplementaryCycleResult = Result<
  SupplementaryCycle,
  PayGroupLockRefusal
>;

/**
 * What editing a Supplementary cycle did: as adding one, or refused as
 * the cycle is unknown or another Pay group's (`notFound`), Archived
 * (`supplementaryCycleArchived`), or has a Live or Superseded Schedule of
 * its own that fixes the Pay frequency and Period start it would change
 * (`structureFixed`, ADR 0060 per Cycle).
 */
export type EditSupplementaryCycleResult =
  | SaveSupplementaryCycleResult
  | { ok: false; failure: "supplementaryCycleArchived" | "structureFixed" };

/** What Entities reads and writes of Supplementary cycles. */
export interface SupplementaryCyclesData {
  /**
   * The Supplementary cycles of the Legal Entity `legalEntityId`'s Pay
   * groups, Archived or not, open ones first, then Archived ones, each by
   * name, ignoring case, then id, each with the Milestone set it uses. None
   * for an unknown or malformed id.
   */
  listSupplementaryCycles(
    legalEntityId: string | undefined,
  ): Promise<SupplementaryCycleListing[]>;
  /**
   * The Pay group `payGroupId`'s Supplementary cycles, Archived or not, in
   * the order they were added (then id), each with the Milestone set it
   * uses. None for an unknown or malformed id.
   */
  listPayGroupCycles(
    payGroupId: string | undefined,
  ): Promise<SupplementaryCycleListing[]>;
  /**
   * Adds a Supplementary cycle to the Legal Entity `legalEntityId`'s Pay
   * group `payGroupId`, by the User, with its Added Change, together, once
   * it holds the Pay group's row lock. Refused for an Archived Pay group or
   * Legal Entity, a newly named Milestone set that's unknown, of another
   * Pay frequency (an Off-cycle milestone set included) or kind, or
   * Archived, and a name another of the Pay group's cycles has: the unique
   * index decides, so of two added at once, the second is refused.
   */
  addSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    input: SupplementaryCycleInput,
  ): Promise<SaveSupplementaryCycleResult>;
  /**
   * Archives the Legal Entity `legalEntityId`'s Pay group `payGroupId`'s
   * Supplementary cycle `cycleId`, by the User, discarding its Drafts, each
   * with a `discarded` Change, "Supplementary cycle archived", and leaving
   * its Live and Superseded Schedules, with its Archived Change, together,
   * once it holds the Pay group's row lock. Writes nothing for one Archived
   * already. Refused while the Pay group or Legal Entity is Archived.
   */
  archiveSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
  ): Promise<ArchiveSupplementaryCycleResult>;
  /**
   * Restores the Supplementary cycle `cycleId`, as
   * `archiveSupplementaryCycle` Archives it, with its Restored Change,
   * bringing none of its Drafts back. Refused while the Pay group or Legal
   * Entity is Archived.
   */
  restoreSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
  ): Promise<ArchiveSupplementaryCycleResult>;
  /**
   * The Legal Entity `legalEntityId`'s Pay group `payGroupId`'s
   * Supplementary cycle `cycleId`, Archived or not: none for an unknown or
   * malformed id, or another's.
   */
  findSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
  ): Promise<SupplementaryCycle | undefined>;
  /**
   * What the Supplementary cycle `cycleId`'s own Schedules make of its
   * Edit form (`PayGroupStructure`, ADR 0060 per Cycle): none for a
   * malformed id.
   */
  findSupplementaryCycleStructure(cycleId: string): Promise<PayGroupStructure>;
  /**
   * Saves the Supplementary cycle `cycleId` as `input` gives it, by the
   * User, with its Edited Change, together, once it holds the Pay group's
   * row lock; a save that changes nothing writes nothing. Refused for an
   * Archived cycle, Pay group or Legal Entity, a name another of the Pay
   * group's cycles has, and a newly named Milestone set refused as
   * `addSupplementaryCycle` refuses one: its own set is kept, Archived or
   * not, unless the Pay frequency changes, which checks it again. A new
   * Pay frequency or Period start is refused (`structureFixed`) if, under
   * the lock, the cycle has a Live or Superseded Schedule of its own, and
   * otherwise discards its Drafts with it (`applyStructureChange`). Its
   * other Drafts go Out of date as the edit changes what they'd be.
   */
  editSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
    input: SupplementaryCycleInput,
  ): Promise<EditSupplementaryCycleResult>;
}

/** A cycle's columns, as the pages show it. */
const cycleColumns = [
  "id",
  "payGroupId",
  "name",
  "frequency",
  "periodStart",
  "ruleKind",
  "ruleDays",
  "ruleWeekday",
  "ruleWeekdayPlacement",
  "ruleDay",
  "ruleMonth",
  "milestoneSetId",
  "archived",
  "createdAt",
] as const;

/** A `supplementary_cycles` row, as `cycleColumns` reads it. */
type CycleRow = Pick<
  Selectable<SupplementaryCycles>,
  (typeof cycleColumns)[number]
>;

/** The Supplementary cycle a row holds. */
export function supplementaryCycleOf(row: CycleRow): SupplementaryCycle {
  return {
    id: row.id,
    payGroupId: row.payGroupId,
    name: row.name,
    frequency: row.frequency,
    periodStart: row.periodStart,
    rule: payDateRuleOf(row),
    milestoneSetId: row.milestoneSetId,
    archived: row.archived,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * `milestoneSetKindOf` in SQL, for the `legal_entities` row a query joins.
 */
const legalEntityKind = sql<MilestoneSetKind>`case when legal_entities.account_id is null then ${sql.lit(milestoneSetKindOf(null))} else ${sql.lit(milestoneSetKindOf(""))} end`;

/**
 * The Supplementary cycles, each with the Milestone set it uses: its own,
 * else its Pay frequency and its Pay group's kind's default. The one place
 * a cycle's effective set is worked out.
 */
export function cyclesWithMilestoneSets(db: Kysely<DB>) {
  return db
    .selectFrom("supplementaryCycles")
    .innerJoin("payGroups", "payGroups.id", "supplementaryCycles.payGroupId")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("milestoneSets as defaults", (join) =>
      join
        .onRef("defaults.frequency", "=", "supplementaryCycles.frequency")
        .on("defaults.isDefault", "=", true)
        .on("defaults.kind", "=", legalEntityKind),
    )
    .leftJoin("milestoneSets as effective", (join) =>
      join.on(
        sql<SqlBool>`effective.id = coalesce(supplementary_cycles.milestone_set_id, defaults.id)`,
      ),
    )
    .select(
      cycleColumns.map((column) => `supplementaryCycles.${column}` as const),
    )
    .select([
      "effective.id as effectiveId",
      "effective.name as effectiveName",
      "effective.archived as effectiveArchived",
    ]);
}

/** A cycle as `cyclesWithMilestoneSets` reads it, as the tab lists it. */
function listingOf(
  row: CycleRow & {
    effectiveId: string | null;
    effectiveName: string | null;
    effectiveArchived: boolean | null;
  },
): SupplementaryCycleListing {
  return {
    ...supplementaryCycleOf(row),
    milestoneSet:
      row.effectiveId === null
        ? undefined
        : {
            id: row.effectiveId,
            name: row.effectiveName!,
            archived: row.effectiveArchived!,
          },
  };
}

/**
 * A Supplementary cycle's fields as its Changes hold them (record kind
 * `supplementary-cycle`): whose it is, its name, its Pay frequency, its
 * Period start, its rule as one field, its Milestone set by name or
 * "Default", and whether it's Archived, with its `id` and `version`.
 */
export function supplementaryCycleChangeFields(
  cycle: SupplementaryCycle & { version: number; milestoneSet: string },
) {
  const {
    id,
    version,
    payGroupId,
    name,
    frequency,
    periodStart,
    rule,
    milestoneSet,
    archived,
  } = cycle;
  return {
    id,
    version,
    payGroupId,
    name,
    frequency,
    periodStart,
    rule,
    milestoneSet,
    archived,
  };
}

/** Entities' Supplementary cycles, in `db`, written by `author`. */
export function createSupplementaryCyclesData(
  db: Kysely<DB>,
  author: Author,
): SupplementaryCyclesData {
  return {
    async listSupplementaryCycles(legalEntityId) {
      if (legalEntityId === undefined || !ulid.test(legalEntityId)) return [];
      const rows = await cyclesWithMilestoneSets(db)
        .where("payGroups.legalEntityId", "=", legalEntityId)
        .orderBy("supplementaryCycles.archived")
        .orderBy(sql`lower(supplementary_cycles.name)`)
        .orderBy("supplementaryCycles.id")
        .execute();
      return rows.map(listingOf);
    },

    async listPayGroupCycles(payGroupId) {
      if (payGroupId === undefined || !ulid.test(payGroupId)) return [];
      const rows = await cyclesWithMilestoneSets(db)
        .where("supplementaryCycles.payGroupId", "=", payGroupId)
        .orderBy("supplementaryCycles.createdAt")
        .orderBy("supplementaryCycles.id")
        .execute();
      return rows.map(listingOf);
    },

    async addSupplementaryCycle(legalEntityId, payGroupId, input) {
      if (!ulid.test(legalEntityId) || !ulid.test(payGroupId)) {
        return { ok: false, failure: "notFound" };
      }
      const { name, milestoneSetId, ...structure } = input;
      return refusingTakenName(
        "supplementary_cycles_name_key",
        () =>
          inTransaction(
            db,
            async (trx): Promise<SaveSupplementaryCycleResult> => {
              const payGroup = await trx
                .selectFrom("payGroups")
                .innerJoin(
                  "legalEntities",
                  "legalEntities.id",
                  "payGroups.legalEntityId",
                )
                .select("legalEntities.accountId")
                .where("payGroups.id", "=", payGroupId)
                .where("payGroups.legalEntityId", "=", legalEntityId)
                .executeTakeFirst();
              if (!payGroup) return { ok: false, failure: "notFound" };
              const refused = await lockPayGroupSchedules(trx, payGroupId);
              if (refused) return { ok: false, failure: refused };
              const refusedSet = await refuseNewMilestoneSet(
                trx,
                milestoneSetId,
                {
                  frequency: structure.frequency,
                  kind: milestoneSetKindOf(payGroup.accountId),
                },
              );
              if (refusedSet) return { ok: false, failure: refusedSet };
              // The Off-cycles' names, under the lock every save of either
              // holds.
              const holder = await cycleNameHolderOf(trx, payGroupId, name);
              if (holder) return { ok: false, failure: "nameTaken", holder };
              const row = await trx
                .insertInto("supplementaryCycles")
                .values({
                  id: newId(),
                  payGroupId,
                  name,
                  ...payDateStructureColumnsOf(structure),
                  milestoneSetId,
                  createdBy: author,
                  updatedBy: author,
                })
                .returning([...cycleColumns, "version"])
                .executeTakeFirstOrThrow();
              const cycle = supplementaryCycleOf(row);
              await addChange(trx, {
                record: "supplementary-cycle",
                kind: "added",
                by: author,
                before: null,
                after: supplementaryCycleChangeFields({
                  ...cycle,
                  version: row.version,
                  milestoneSet: await milestoneSetChangeValue(
                    trx,
                    milestoneSetId,
                  ),
                }),
              });
              return { ok: true, value: cycle };
            },
          ),
        () => holderOf(payGroupId, name),
      );
    },

    async findSupplementaryCycle(legalEntityId, payGroupId, cycleId) {
      if (![legalEntityId, payGroupId, cycleId].every((id) => ulid.test(id))) {
        return undefined;
      }
      const row = await db
        .selectFrom("supplementaryCycles")
        .innerJoin(
          "payGroups",
          "payGroups.id",
          "supplementaryCycles.payGroupId",
        )
        .select(
          cycleColumns.map(
            (column) => `supplementaryCycles.${column}` as const,
          ),
        )
        .where("supplementaryCycles.id", "=", cycleId)
        .where("supplementaryCycles.payGroupId", "=", payGroupId)
        .where("payGroups.legalEntityId", "=", legalEntityId)
        .executeTakeFirst();
      return row && supplementaryCycleOf(row);
    },

    async findSupplementaryCycleStructure(cycleId) {
      if (!ulid.test(cycleId)) return { fixed: false, drafts: 0 };
      const cycle = await db
        .selectFrom("supplementaryCycles")
        .select("payGroupId")
        .where("id", "=", cycleId)
        .executeTakeFirst();
      if (!cycle) return { fixed: false, drafts: 0 };
      return cycleStructureOf(
        db,
        supplementaryCycleKeyOf(cycle.payGroupId, cycleId),
      );
    },

    async editSupplementaryCycle(legalEntityId, payGroupId, cycleId, input) {
      if (![legalEntityId, payGroupId, cycleId].every((id) => ulid.test(id))) {
        return { ok: false, failure: "notFound" };
      }
      const { name, milestoneSetId, ...structure } = input;
      return refusingTakenName(
        "supplementary_cycles_name_key",
        () =>
          inTransaction(
            db,
            async (trx): Promise<EditSupplementaryCycleResult> => {
              const payGroup = await trx
                .selectFrom("payGroups")
                .innerJoin(
                  "legalEntities",
                  "legalEntities.id",
                  "payGroups.legalEntityId",
                )
                .select("legalEntities.accountId")
                .where("payGroups.id", "=", payGroupId)
                .where("payGroups.legalEntityId", "=", legalEntityId)
                .executeTakeFirst();
              if (!payGroup) return { ok: false, failure: "notFound" };
              const refused = await lockPayGroupSchedules(trx, payGroupId);
              if (refused) return { ok: false, failure: refused };
              const current = await trx
                .selectFrom("supplementaryCycles")
                .select([...cycleColumns, "version"])
                .where("id", "=", cycleId)
                .where("payGroupId", "=", payGroupId)
                .executeTakeFirst();
              if (!current) return { ok: false, failure: "notFound" };
              if (current.archived) {
                return { ok: false, failure: "supplementaryCycleArchived" };
              }
              // A set is of one Pay frequency, so a new one checks even the
              // set the cycle names already.
              const refusedSet = await refuseNewMilestoneSet(
                trx,
                milestoneSetId,
                {
                  frequency: structure.frequency,
                  kind: milestoneSetKindOf(payGroup.accountId),
                },
                structure.frequency === current.frequency
                  ? current.milestoneSetId
                  : null,
              );
              if (refusedSet) return { ok: false, failure: refusedSet };
              const before = supplementaryCycleOf(current);
              // Built as a row reads, so it compares field for field.
              const edited = supplementaryCycleOf({
                ...current,
                name,
                ...payDateStructureColumnsOf(structure),
                milestoneSetId,
              });
              if (JSON.stringify(edited) === JSON.stringify(before)) {
                return { ok: true, value: before };
              }
              const holder = await cycleNameHolderOf(
                trx,
                payGroupId,
                name,
                cycleId,
              );
              if (holder) return { ok: false, failure: "nameTaken", holder };
              // Last, as a refused save still commits what it's written.
              const fixed = await applyStructureChange(
                trx,
                author,
                supplementaryCycleKeyOf(payGroupId, cycleId),
                current,
                structure,
              );
              if (fixed) return { ok: false, failure: fixed };
              const row = await trx
                .updateTable("supplementaryCycles")
                .set({
                  name,
                  ...payDateStructureColumnsOf(structure),
                  milestoneSetId,
                  ...updatedBy(author),
                })
                .where("id", "=", cycleId)
                .returning([...cycleColumns, "version"])
                .executeTakeFirstOrThrow();
              const cycle = supplementaryCycleOf(row);
              await addChange(trx, {
                record: "supplementary-cycle",
                kind: "edited",
                by: author,
                before: supplementaryCycleChangeFields({
                  ...before,
                  version: current.version,
                  milestoneSet: await milestoneSetChangeValue(
                    trx,
                    current.milestoneSetId,
                  ),
                }),
                after: supplementaryCycleChangeFields({
                  ...cycle,
                  version: row.version,
                  milestoneSet: await milestoneSetChangeValue(
                    trx,
                    milestoneSetId,
                  ),
                }),
              });
              return { ok: true, value: cycle };
            },
          ),
        () => holderOf(payGroupId, name, cycleId),
      );
    },

    archiveSupplementaryCycle: (legalEntityId, payGroupId, cycleId) =>
      setArchived(legalEntityId, payGroupId, cycleId, true),

    restoreSupplementaryCycle: (legalEntityId, payGroupId, cycleId) =>
      setArchived(legalEntityId, payGroupId, cycleId, false),
  };

  /**
   * Archives or Restores the Supplementary cycle `cycleId`, writing it and
   * its Change only if that changes it, discarding its Drafts should it
   * Archive it.
   */
  async function setArchived(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
    archived: boolean,
  ): Promise<ArchiveSupplementaryCycleResult> {
    if (![legalEntityId, payGroupId, cycleId].every((id) => ulid.test(id))) {
      return { ok: false, failure: "notFound" };
    }
    return inTransaction(db, async (trx) => {
      const payGroup = await trx
        .selectFrom("payGroups")
        .select("id")
        .where("id", "=", payGroupId)
        .where("legalEntityId", "=", legalEntityId)
        .executeTakeFirst();
      if (!payGroup) return { ok: false, failure: "notFound" };
      const refused = await lockPayGroupSchedules(trx, payGroupId);
      if (refused) return { ok: false, failure: refused };
      const current = await trx
        .selectFrom("supplementaryCycles")
        .select([...cycleColumns, "version"])
        .where("id", "=", cycleId)
        .where("payGroupId", "=", payGroupId)
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived === archived) {
        return { ok: true, value: supplementaryCycleOf(current) };
      }
      if (archived) {
        await discardEveryDraft(
          trx,
          author,
          supplementaryCycleKeyOf(payGroupId, cycleId),
          discardReasons.supplementaryCycleArchived,
        );
      }
      const row = await trx
        .updateTable("supplementaryCycles")
        .set({ archived, ...updatedBy(author) })
        .where("id", "=", cycleId)
        .returning([...cycleColumns, "version"])
        .executeTakeFirstOrThrow();
      await addChange(trx, {
        record: "supplementary-cycle",
        kind: archived ? "archived" : "restored",
        by: author,
        before: {
          id: cycleId,
          version: current.version,
          archived: current.archived,
        },
        after: { id: cycleId, version: row.version, archived },
      });
      return { ok: true, value: supplementaryCycleOf(row) };
    });
  }

  /**
   * The Pay group `payGroupId`'s cycle, other than `except`, whose name is
   * `name`, ignoring case: what a clash on its name index was with.
   */
  async function holderOf(payGroupId: string, name: string, except?: string) {
    return (await cycleNameHolderOf(db, payGroupId, name, except))!;
  }
}
