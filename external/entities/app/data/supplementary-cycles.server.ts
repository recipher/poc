// A Pay group's Supplementary cycles (ADR 0089), in `supplementary_cycles`,
// and their History, record kind `supplementary-cycle`, read beside the
// Legal Entity's.
import { newId, type Author, type Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Selectable } from "kysely";

import type { DB, SupplementaryCycles } from "../../db/types.ts";
import {
  milestoneSetKindOf,
  type MilestoneSetRefusal,
} from "../lib/pay-group-milestone-sets.ts";
import type { PayDateStructure, PayGroupStructure } from "../lib/pay-groups.ts";
import { supplementaryCycleKeyOf } from "../lib/schedules/schedule-keys.ts";
import type { SupplementaryCycle } from "../lib/supplementary-cycles.ts";
import { ulid } from "../lib/ulid.ts";

import { withEffectiveMilestoneSets } from "./effective-milestone-sets.server.ts";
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
  announcingRecord,
  refusingTakenName,
  updatedBy,
  type NameHolder,
  type NameTaken,
} from "./writes.server.ts";

export interface SupplementaryCycleInput extends PayDateStructure {
  name: string;
  milestoneSetId: string | null;
}

export interface SupplementaryCycleListing extends SupplementaryCycle {
  milestoneSet: { id: string; name: string; archived: boolean } | undefined;
}

export type SaveSupplementaryCycleResult =
  | Result<SupplementaryCycle, PayGroupLockRefusal | MilestoneSetRefusal>
  | NameTaken<NameHolder>;

export type ArchiveSupplementaryCycleResult = Result<
  SupplementaryCycle,
  PayGroupLockRefusal
>;

export type EditSupplementaryCycleResult =
  | SaveSupplementaryCycleResult
  | { ok: false; failure: "supplementaryCycleArchived" | "structureFixed" };

export interface SupplementaryCyclesData {
  listSupplementaryCycles(
    legalEntityId: string | undefined,
  ): Promise<SupplementaryCycleListing[]>;
  listPayGroupCycles(
    payGroupId: string | undefined,
  ): Promise<SupplementaryCycleListing[]>;
  addSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    input: SupplementaryCycleInput,
  ): Promise<SaveSupplementaryCycleResult>;
  archiveSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
  ): Promise<ArchiveSupplementaryCycleResult>;
  restoreSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
  ): Promise<ArchiveSupplementaryCycleResult>;
  findSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
  ): Promise<SupplementaryCycle | undefined>;
  findSupplementaryCycleStructure(cycleId: string): Promise<PayGroupStructure>;
  editSupplementaryCycle(
    legalEntityId: string,
    payGroupId: string,
    cycleId: string,
    input: SupplementaryCycleInput,
  ): Promise<EditSupplementaryCycleResult>;
}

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

type CycleRow = Pick<
  Selectable<SupplementaryCycles>,
  (typeof cycleColumns)[number]
>;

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

export function cyclesWithMilestoneSets(db: Kysely<DB>) {
  return withEffectiveMilestoneSets(db, "supplementaryCycles").select(
    cycleColumns.map((column) => `supplementaryCycles.${column}` as const),
  );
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

/**
 * Entities' Supplementary cycles, in `db`, written by `author`. Each write
 * that changes one announces it to `publisher`, through the outbox
 * (`announcingRecord`); the seed's, with none, announce nothing.
 */
export function createSupplementaryCyclesData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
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
          announcingRecord(
            db,
            author,
            publisher,
            async (trx, announce): Promise<SaveSupplementaryCycleResult> => {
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
              await announce("supplementaryCycles", "added", cycle.id, null);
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
          announcingRecord(
            db,
            author,
            publisher,
            async (trx, announce): Promise<EditSupplementaryCycleResult> => {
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
              const changed = await addChange(trx, {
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
              await announce(
                "supplementaryCycles",
                "changed",
                cycleId,
                changed,
              );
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
    return announcingRecord(db, author, publisher, async (trx, announce) => {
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
      const before = await addChange(trx, {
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
      await announce(
        "supplementaryCycles",
        archived ? "archived" : "restored",
        cycleId,
        before,
      );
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
