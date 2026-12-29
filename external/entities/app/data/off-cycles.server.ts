// A Pay group's Off-cycles (ADR 0089), in `off_cycles`, and their
// History, record kind `off-cycle`, read on the Pay group's Changes tab
// in Schedules.
import { newId, type Author, type Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { MilestoneSetKind } from "../lib/milestone-sets.ts";
import {
  isPickablePayDate,
  pickablePayDates,
  type OffCycle,
} from "../lib/off-cycles.ts";
import {
  milestoneSetKindOf,
  type MilestoneSetRefusal,
} from "../lib/pay-group-milestone-sets.ts";
import { addDays } from "../lib/schedules/days.ts";
import { todayInUtc } from "../lib/schedules/pay-periods.ts";
import { offCycleKeyOf } from "../lib/schedules/schedule-keys.ts";
import {
  calculateOffCycleSchedule,
  type UnmadeReason,
} from "../lib/schedules/schedule.ts";
import { ulid } from "../lib/ulid.ts";

import {
  cycleNameHolderOf,
  offCycleChangeFields,
  offCycleColumns,
  offCycleOf,
  offCyclesWithMilestoneSets,
} from "./off-cycle-records.server.ts";
import {
  milestoneSetChangeValue,
  refuseNewMilestoneSet,
} from "./pay-group-milestone-sets.server.ts";
import {
  generateOffCycleIn,
  type OffCycleGeneration,
} from "./schedule-generation.server.ts";
import { loadPickedInputs } from "./schedule-inputs.server.ts";
import { offCycleLandingOf } from "./schedule-recalculation.server.ts";
import {
  discardEveryDraft,
  discardReasons,
  lockPayGroupSchedules,
  type PayGroupLockRefusal,
} from "./schedule-records.server.ts";
import {
  announcingRecord,
  inTransaction,
  refusingTakenName,
  updatedBy,
  type NameHolder,
  type NameTaken,
} from "./writes.server.ts";

export interface OffCycleInput {
  name: string;
  payDate: string;
  milestoneSetId: string | null;
}

export interface OffCycleListing extends OffCycle {
  milestoneSet: { id: string; name: string; archived: boolean } | undefined;
}

export type AddOffCycleRefusal =
  | PayGroupLockRefusal
  | MilestoneSetRefusal
  | "payDateOutOfRange"
  | "noMilestoneSet";

export interface AddedOffCycle {
  offCycle: OffCycle;
  generation: OffCycleGeneration;
}

export type AddOffCycleResult =
  Result<AddedOffCycle, AddOffCycleRefusal> | NameTaken<NameHolder>;

export type EditOffCycleRefusal = AddOffCycleRefusal | "offCycleArchived";

export type EditOffCycleResult =
  Result<OffCycle, EditOffCycleRefusal> | NameTaken<NameHolder>;

export type GenerateOffCycleRefusal =
  PayGroupLockRefusal | "offCycleArchived" | "payDatePast" | "noMilestoneSet";

export type GenerateOffCycleResult = Result<
  OffCycleGeneration,
  GenerateOffCycleRefusal
>;

export type ArchiveOffCycleResult = Result<OffCycle, PayGroupLockRefusal>;

export interface OffCycleMilestoneSetChoice {
  id: string;
  name: string;
  kind: MilestoneSetKind;
  isDefault: boolean;
  archived: boolean;
}

export interface UnmadePayDates {
  from: string;
  to: string;
  reasons: UnmadeReason[];
}

export interface OffCyclesData {
  listPayGroupOffCycles(payGroupId: string): Promise<OffCycleListing[]>;
  addOffCycle(
    payGroupId: string,
    input: OffCycleInput,
  ): Promise<AddOffCycleResult>;
  editOffCycle(
    payGroupId: string,
    offCycleId: string,
    input: OffCycleInput,
  ): Promise<EditOffCycleResult>;
  generateOffCycleAgain(
    payGroupId: string,
    offCycleId: string,
  ): Promise<GenerateOffCycleResult>;
  archiveOffCycle(
    payGroupId: string,
    offCycleId: string,
  ): Promise<ArchiveOffCycleResult>;
  restoreOffCycle(
    payGroupId: string,
    offCycleId: string,
  ): Promise<ArchiveOffCycleResult>;
  listOffCycleMilestoneSetChoices(options?: {
    kind?: MilestoneSetKind;
  }): Promise<OffCycleMilestoneSetChoice[]>;
  unmadeOffCyclePayDates(
    payGroupId: string,
    milestoneSetId: string | null,
  ): Promise<UnmadePayDates[]>;
  offCyclePayDateLanding(
    payGroupId: string,
    offCycleId: string,
  ): Promise<string | undefined>;
}

export function createOffCyclesData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
): OffCyclesData {
  const announcing = <R>(write: Parameters<typeof announcingRecord<R>>[3]) =>
    announcingRecord(db, author, publisher, write);

  return {
    async listPayGroupOffCycles(payGroupId) {
      if (!ulid.test(payGroupId)) return [];
      const rows = await offCyclesWithMilestoneSets(db)
        .where("offCycles.payGroupId", "=", payGroupId)
        .orderBy("offCycles.createdAt")
        .orderBy("offCycles.id")
        .execute();
      return rows.map((row) => ({
        ...offCycleOf(row),
        milestoneSet:
          row.effectiveId === null
            ? undefined
            : {
                id: row.effectiveId,
                name: row.effectiveName!,
                archived: row.effectiveArchived!,
              },
      }));
    },

    async addOffCycle(payGroupId, input) {
      if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
      const { name, payDate, milestoneSetId } = input;
      if (!isPickablePayDate(payDate, todayInUtc())) {
        return { ok: false, failure: "payDateOutOfRange" };
      }
      return refusingTakenName(
        "off_cycles_name_key",
        () =>
          announcing(async (trx, announce): Promise<AddOffCycleResult> => {
            const payGroup = await trx
              .selectFrom("payGroups")
              .innerJoin(
                "legalEntities",
                "legalEntities.id",
                "payGroups.legalEntityId",
              )
              .select("legalEntities.accountId")
              .where("payGroups.id", "=", payGroupId)
              .executeTakeFirst();
            if (!payGroup) return { ok: false, failure: "notFound" };
            const refused = await lockPayGroupSchedules(trx, payGroupId);
            if (refused) return { ok: false, failure: refused };
            const kind = milestoneSetKindOf(payGroup.accountId);
            const refusedSet = await refuseNewMilestoneSet(
              trx,
              milestoneSetId,
              { frequency: null, kind },
            );
            if (refusedSet) return { ok: false, failure: refusedSet };
            if (milestoneSetId === null && !(await defaultSetOf(trx, kind))) {
              return { ok: false, failure: "noMilestoneSet" };
            }
            // The other table's names, under the lock every save of
            // either holds.
            const holder = await cycleNameHolderOf(trx, payGroupId, name);
            if (holder) return { ok: false, failure: "nameTaken", holder };
            const row = await trx
              .insertInto("offCycles")
              .values({
                id: newId(),
                payGroupId,
                name,
                payDate,
                milestoneSetId,
                createdBy: author,
                updatedBy: author,
              })
              .returning([...offCycleColumns, "version"])
              .executeTakeFirstOrThrow();
            const offCycle = offCycleOf(row);
            await addChange(trx, {
              record: "off-cycle",
              kind: "added",
              by: author,
              before: null,
              after: offCycleChangeFields({
                ...offCycle,
                version: row.version,
                milestoneSet: await milestoneSetChangeValue(
                  trx,
                  milestoneSetId,
                ),
              }),
            });
            const generated = await generateOffCycleIn(
              trx,
              author,
              offCycleKeyOf(payGroupId, offCycle.id),
            );
            // Its Pay group and set were checked above, under the lock.
            if (!generated.ok) throw new Error(generated.failure);
            await announce("offCycles", "added", offCycle.id, null);
            return {
              ok: true,
              value: { offCycle, generation: generated.value },
            };
          }),
        async () => (await cycleNameHolderOf(db, payGroupId, name))!,
      );
    },

    async editOffCycle(payGroupId, offCycleId, input) {
      if (![payGroupId, offCycleId].every((id) => ulid.test(id))) {
        return { ok: false, failure: "notFound" };
      }
      const { name, payDate, milestoneSetId } = input;
      return refusingTakenName(
        "off_cycles_name_key",
        () =>
          announcing(async (trx, announce): Promise<EditOffCycleResult> => {
            const locked = await lockOffCycle(trx, payGroupId, offCycleId);
            if (!locked.ok) return locked;
            const { accountId, current } = locked.value;
            if (current.archived) {
              return { ok: false, failure: "offCycleArchived" };
            }
            // Only a new date is bounded: one whose picked date has passed
            // can still be renamed or given another set.
            if (
              payDate !== current.payDate &&
              !isPickablePayDate(payDate, todayInUtc())
            ) {
              return { ok: false, failure: "payDateOutOfRange" };
            }
            const kind = milestoneSetKindOf(accountId);
            const refusedSet = await refuseNewMilestoneSet(
              trx,
              milestoneSetId,
              { frequency: null, kind },
              current.milestoneSetId,
            );
            if (refusedSet) return { ok: false, failure: refusedSet };
            if (milestoneSetId === null && !(await defaultSetOf(trx, kind))) {
              return { ok: false, failure: "noMilestoneSet" };
            }
            const before = offCycleOf(current);
            const edited = offCycleOf({
              ...current,
              name,
              payDate,
              milestoneSetId,
            });
            if (JSON.stringify(edited) === JSON.stringify(before)) {
              return { ok: true, value: before };
            }
            const holder = await cycleNameHolderOf(
              trx,
              payGroupId,
              name,
              offCycleId,
            );
            if (holder) return { ok: false, failure: "nameTaken", holder };
            const row = await trx
              .updateTable("offCycles")
              .set({ name, payDate, milestoneSetId, ...updatedBy(author) })
              .where("id", "=", offCycleId)
              .returning([...offCycleColumns, "version"])
              .executeTakeFirstOrThrow();
            const offCycle = offCycleOf(row);
            const changed = await addChange(trx, {
              record: "off-cycle",
              kind: "edited",
              by: author,
              before: offCycleChangeFields({
                ...before,
                version: current.version,
                milestoneSet: await milestoneSetChangeValue(
                  trx,
                  current.milestoneSetId,
                ),
              }),
              after: offCycleChangeFields({
                ...offCycle,
                version: row.version,
                milestoneSet: await milestoneSetChangeValue(
                  trx,
                  milestoneSetId,
                ),
              }),
            });
            await announce("offCycles", "changed", offCycleId, changed);
            return { ok: true, value: offCycle };
          }),
        async () =>
          (await cycleNameHolderOf(db, payGroupId, name, offCycleId))!,
      );
    },

    async generateOffCycleAgain(payGroupId, offCycleId) {
      if (![payGroupId, offCycleId].every((id) => ulid.test(id))) {
        return { ok: false, failure: "notFound" };
      }
      return inTransaction(db, async (trx): Promise<GenerateOffCycleResult> => {
        const locked = await lockOffCycle(trx, payGroupId, offCycleId);
        if (!locked.ok) return locked;
        const { current } = locked.value;
        if (current.archived) return { ok: false, failure: "offCycleArchived" };
        if (current.payDate < todayInUtc()) {
          return { ok: false, failure: "payDatePast" };
        }
        return generateOffCycleIn(
          trx,
          author,
          offCycleKeyOf(payGroupId, offCycleId),
        );
      });
    },

    archiveOffCycle: (payGroupId, offCycleId) =>
      setArchived(payGroupId, offCycleId, true),

    restoreOffCycle: (payGroupId, offCycleId) =>
      setArchived(payGroupId, offCycleId, false),

    async listOffCycleMilestoneSetChoices({ kind } = {}) {
      return db
        .selectFrom("milestoneSets")
        .select(["id", "name", "kind", "isDefault", "archived"])
        .where("frequency", "is", null)
        .where("archived", "=", false)
        .$if(kind !== undefined, (qb) => qb.where("kind", "=", kind!))
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
    },

    async unmadeOffCyclePayDates(payGroupId, milestoneSetId) {
      if (!ulid.test(payGroupId)) return [];
      if (milestoneSetId !== null && !ulid.test(milestoneSetId)) return [];
      const payGroup = await db
        .selectFrom("payGroups")
        .innerJoin(
          "legalEntities",
          "legalEntities.id",
          "payGroups.legalEntityId",
        )
        .select("legalEntities.accountId")
        .where("payGroups.id", "=", payGroupId)
        .executeTakeFirst();
      if (!payGroup) return [];
      const setId =
        milestoneSetId ??
        (await defaultSetOf(db, milestoneSetKindOf(payGroup.accountId)))?.id;
      if (!setId) return [];
      const { from, to } = pickablePayDates(todayInUtc());
      const loaded = await loadPickedInputs(db, payGroupId, {
        payDate: from,
        milestoneSetId: setId,
        from,
        to,
      });
      const input = loaded?.input;
      if (!input) return [];
      const runs: UnmadePayDates[] = [];
      for (let payDate = from; payDate <= to; payDate = addDays(payDate, 1)) {
        const outcome = calculateOffCycleSchedule({ ...input, payDate });
        const reasons = outcome.kind === "unmade" ? outcome.reasons : [];
        const last = runs.at(-1);
        if (reasons.length === 0) continue;
        if (
          last?.to === addDays(payDate, -1) &&
          JSON.stringify(last.reasons) === JSON.stringify(reasons)
        ) {
          last.to = payDate;
        } else {
          runs.push({ from: payDate, to: payDate, reasons });
        }
      }
      return runs;
    },

    offCyclePayDateLanding: (payGroupId, offCycleId) =>
      offCycleLandingOf(db, offCycleKeyOf(payGroupId, offCycleId)),
  };

  async function setArchived(
    payGroupId: string,
    offCycleId: string,
    archived: boolean,
  ): Promise<ArchiveOffCycleResult> {
    if (![payGroupId, offCycleId].every((id) => ulid.test(id))) {
      return { ok: false, failure: "notFound" };
    }
    return announcing(async (trx, announce): Promise<ArchiveOffCycleResult> => {
      const locked = await lockOffCycle(trx, payGroupId, offCycleId);
      if (!locked.ok) return locked;
      const { current } = locked.value;
      if (current.archived === archived) {
        return { ok: true, value: offCycleOf(current) };
      }
      if (archived) {
        await discardEveryDraft(
          trx,
          author,
          offCycleKeyOf(payGroupId, offCycleId),
          discardReasons.offCycleArchived,
        );
      }
      const row = await trx
        .updateTable("offCycles")
        .set({ archived, ...updatedBy(author) })
        .where("id", "=", offCycleId)
        .returning([...offCycleColumns, "version"])
        .executeTakeFirstOrThrow();
      const before = await addChange(trx, {
        record: "off-cycle",
        kind: archived ? "archived" : "restored",
        by: author,
        before: {
          id: offCycleId,
          version: current.version,
          archived: current.archived,
        },
        after: { id: offCycleId, version: row.version, archived },
      });
      await announce(
        "offCycles",
        archived ? "archived" : "restored",
        offCycleId,
        before,
      );
      return { ok: true, value: offCycleOf(row) };
    });
  }
}

async function lockOffCycle(
  trx: Transaction<DB>,
  payGroupId: string,
  offCycleId: string,
) {
  const payGroup = await trx
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .select("legalEntities.accountId")
    .where("payGroups.id", "=", payGroupId)
    .executeTakeFirst();
  if (!payGroup) return { ok: false as const, failure: "notFound" as const };
  const refused = await lockPayGroupSchedules(trx, payGroupId);
  if (refused) return { ok: false as const, failure: refused };
  const current = await trx
    .selectFrom("offCycles")
    .select([...offCycleColumns, "version"])
    .where("id", "=", offCycleId)
    .where("payGroupId", "=", payGroupId)
    .executeTakeFirst();
  if (!current) return { ok: false as const, failure: "notFound" as const };
  return {
    ok: true as const,
    value: { accountId: payGroup.accountId, current },
  };
}

function defaultSetOf(db: Kysely<DB>, kind: MilestoneSetKind) {
  return db
    .selectFrom("milestoneSets")
    .select("id")
    .where("frequency", "is", null)
    .where("isDefault", "=", true)
    .where("kind", "=", kind)
    .executeTakeFirst();
}
