// A Pay group's Off-cycles (ADR 0089), in `off_cycles`, and their
// History, record kind `off-cycle`, read on the Pay group's Changes tab
// in Schedules.
import { newId, type Author, type Result } from "@poc/db";
import { addChange } from "@poc/history";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { MilestoneSetKind } from "../lib/milestone-sets.ts";
import { isPickablePayDate, pickablePayDates, type OffCycle } from "../lib/off-cycles.ts";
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
import {
  lockPayGroupSchedules,
  type PayGroupLockRefusal,
} from "./schedule-records.server.ts";
import {
  inTransaction,
  refusingTakenName,
  type NameHolder,
  type NameTaken,
} from "./writes.server.ts";

/** What an Administrator submits for an Off-cycle, parsed. */
export interface OffCycleInput {
  name: string;
  /** As picked, before any move off a non-working day. */
  payDate: string;
  milestoneSetId: string | null;
}

/**
 * An Off-cycle as the Schedules tab shows it: with the Milestone set it
 * uses, its own or the default it follows now, at its name, `undefined`
 * should it follow a default there's none of.
 */
export interface OffCycleListing extends OffCycle {
  milestoneSet: { id: string; name: string; archived: boolean } | undefined;
}

/**
 * Why an Off-cycle wasn't added: the Pay group is unknown (`notFound`),
 * it or its Legal Entity is Archived, its picked Pay date is before today
 * (UTC) or after the end of next year (`payDateOutOfRange`), the Milestone
 * set it names is refused (`MilestoneSetRefusal`: one with a Pay
 * frequency is `milestoneSetOtherFrequency`), or it follows a default
 * there's none of (`noMilestoneSet`).
 */
export type AddOffCycleRefusal =
  | PayGroupLockRefusal
  | MilestoneSetRefusal
  | "payDateOutOfRange"
  | "noMilestoneSet";

/** An Off-cycle added, and the Generation that made its Draft, or didn't. */
export interface AddedOffCycle {
  offCycle: OffCycle;
  generation: OffCycleGeneration;
}

/**
 * What adding an Off-cycle did: added it, refused it, or refused it
 * because `holder`, one of the Pay group's Supplementary cycles or
 * Off-cycles, Archived or not, has its name, ignoring case.
 */
export type AddOffCycleResult =
  | Result<AddedOffCycle, AddOffCycleRefusal>
  | NameTaken<NameHolder>;

/** An Off-cycle milestone set an Off-cycle may name. */
export interface OffCycleMilestoneSetChoice {
  id: string;
  name: string;
  kind: MilestoneSetKind;
  isDefault: boolean;
  archived: boolean;
}

/**
 * A run of picked Pay dates, `from` to `to`, an Off-cycle couldn't be
 * generated for today, and why.
 */
export interface UnmadePayDates {
  from: string;
  to: string;
  reasons: UnmadeReason[];
}

/** What Entities reads and writes of Off-cycles. */
export interface OffCyclesData {
  /**
   * The Pay group `payGroupId`'s Off-cycles, Archived or not, as added
   * (then id), each with the Milestone set it uses. None for an unknown or
   * malformed id.
   */
  listPayGroupOffCycles(payGroupId: string): Promise<OffCycleListing[]>;
  /**
   * Adds an Off-cycle to the Pay group `payGroupId` and generates its
   * Draft, by the User, in one action, once it holds the Pay group's row
   * lock: the Off-cycle with its Added Change, and a Generation of it
   * (`generateOffCycleIn`), which makes no Draft when it can't, such as
   * for a Country-year Entities doesn't hold. Refused as
   * `AddOffCycleRefusal` says, and for a name another of the Pay group's
   * Supplementary cycles or Off-cycles has: checked across both under the
   * lock, and by the unique index, so of two added at once, the second is
   * refused.
   */
  addOffCycle(
    payGroupId: string,
    input: OffCycleInput,
  ): Promise<AddOffCycleResult>;
  /**
   * The Off-cycle milestone sets an Off-cycle may name, by name, ignoring
   * case, then id: the open ones, of `kind` if given.
   */
  listOffCycleMilestoneSetChoices(options?: {
    kind?: MilestoneSetKind;
  }): Promise<OffCycleMilestoneSetChoice[]>;
  /**
   * The Pay dates an Off-cycle of the Pay group `payGroupId` naming the
   * Milestone set `milestoneSetId` (its Off-cycle pool's default of the
   * Pay group's kind for `null`) may be picked for today, from today (UTC)
   * to the end of next year, that it couldn't be generated for, in runs,
   * each with why, by the same calculation as generating: the Add
   * dialog's pre-check. None for an unknown Pay group or set.
   */
  unmadeOffCyclePayDates(
    payGroupId: string,
    milestoneSetId: string | null,
  ): Promise<UnmadePayDates[]>;
}

/** Entities' Off-cycles, in `db`, written by `author`. */
export function createOffCyclesData(
  db: Kysely<DB>,
  author: Author,
): OffCyclesData {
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
          inTransaction(db, async (trx): Promise<AddOffCycleResult> => {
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
            if (
              milestoneSetId === null &&
              !(await defaultSetOf(trx, kind))
            ) {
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
            return {
              ok: true,
              value: { offCycle, generation: generated.value },
            };
          }),
        async () => (await cycleNameHolderOf(db, payGroupId, name))!,
      );
    },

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
  };
}

/** The Off-cycle pool's default of `kind`, if there's one, read in `db`. */
function defaultSetOf(db: Kysely<DB>, kind: MilestoneSetKind) {
  return db
    .selectFrom("milestoneSets")
    .select("id")
    .where("frequency", "is", null)
    .where("isDefault", "=", true)
    .where("kind", "=", kind)
    .executeTakeFirst();
}
