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
import {
  loadOffCycleScheduleInputs,
  loadPickedInputs,
} from "./schedule-inputs.server.ts";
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
  Result<AddedOffCycle, AddOffCycleRefusal> | NameTaken<NameHolder>;

/**
 * Why an Off-cycle wasn't edited: as for adding one, and because it's
 * Archived (`offCycleArchived`). `notFound` is for one not of the Pay
 * group.
 */
export type EditOffCycleRefusal = AddOffCycleRefusal | "offCycleArchived";

/** What editing an Off-cycle did: as for adding one, with no Generation. */
export type EditOffCycleResult =
  Result<OffCycle, EditOffCycleRefusal> | NameTaken<NameHolder>;

/**
 * Why an Off-cycle wasn't generated again: its Pay group or Legal Entity
 * is Archived, or it is (`offCycleArchived`), its picked Pay date is
 * before today, UTC (`payDatePast`), or it follows a default there's none
 * of (`noMilestoneSet`).
 */
export type GenerateOffCycleRefusal =
  PayGroupLockRefusal | "offCycleArchived" | "payDatePast" | "noMilestoneSet";

/** What generating an Off-cycle again did. */
export type GenerateOffCycleResult = Result<
  OffCycleGeneration,
  GenerateOffCycleRefusal
>;

/**
 * What Archiving or Restoring an Off-cycle did: both are refused while its
 * Pay group or Legal Entity is Archived.
 */
export type ArchiveOffCycleResult = Result<OffCycle, PayGroupLockRefusal>;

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
   * Edits the Pay group `payGroupId`'s open Off-cycle `offCycleId`: its
   * name, picked Pay date (pickable today, as for adding) and Milestone
   * set, Live or not, under the Pay group's row lock, with an `edited`
   * Change. It generates nothing: its Draft, if any, is Out of date. A save
   * that changes nothing writes nothing. Refused as `EditOffCycleRefusal`
   * says, and for a name another of the Pay group's Supplementary cycles or
   * Off-cycles has.
   */
  editOffCycle(
    payGroupId: string,
    offCycleId: string,
    input: OffCycleInput,
  ): Promise<EditOffCycleResult>;
  /**
   * Generates the Pay group `payGroupId`'s open Off-cycle `offCycleId`
   * again, under the Pay group's row lock, as `generateOffCycleIn` does:
   * an unchanged Draft is kept and moved to the new Generation, else it's
   * replaced. Refused while its picked Pay date is past.
   */
  generateOffCycleAgain(
    payGroupId: string,
    offCycleId: string,
  ): Promise<GenerateOffCycleResult>;
  /**
   * Archives the Pay group `payGroupId`'s Off-cycle `offCycleId`, calling
   * it off: discards its Draft ("Off-cycle archived") and leaves its Live
   * Schedule, if any, Live. Its name stays taken. Records an `archived`
   * Change; does nothing for one already Archived.
   */
  archiveOffCycle(
    payGroupId: string,
    offCycleId: string,
  ): Promise<ArchiveOffCycleResult>;
  /**
   * Restores the Pay group `payGroupId`'s Archived Off-cycle `offCycleId`,
   * bringing no Draft back, with a `restored` Change; does nothing for an
   * open one. Refused while its Pay group or Legal Entity is Archived.
   */
  restoreOffCycle(
    payGroupId: string,
    offCycleId: string,
  ): Promise<ArchiveOffCycleResult>;
  /**
   * The Off-cycle milestone sets an Off-cycle may name, by name, ignoring
   * case, then id: the open ones, of `kind` if given.
   */
  listOffCycleMilestoneSetChoices(options?: {
    kind?: MilestoneSetKind;
  }): Promise<OffCycleMilestoneSetChoice[]>;
  /**
   * Of the Pay dates pickable today (from today, UTC, to the end of next
   * year), those an Off-cycle of the Pay group `payGroupId` naming the
   * Milestone set `milestoneSetId` (its Off-cycle pool's default of the
   * Pay group's kind for `null`) couldn't be generated for, in runs, each
   * with why, by the same calculation as generating: the Add dialog's
   * pre-check. None for an unknown Pay group or set.
   */
  unmadeOffCyclePayDates(
    payGroupId: string,
    milestoneSetId: string | null,
  ): Promise<UnmadePayDates[]>;
  /**
   * The day the Pay group `payGroupId`'s Off-cycle `offCycleId`'s picked
   * Pay date lands on, by the same calculation as generating, today: moved
   * to the working day before should it not be one. Worked out from the
   * picked date, so a Draft or Live Schedule made before a re-date doesn't
   * say it. `undefined` for an unknown or malformed id, or one it can't be
   * worked out for, such as for a Country-year Entities doesn't hold.
   */
  offCyclePayDateLanding(
    payGroupId: string,
    offCycleId: string,
  ): Promise<string | undefined>;
}

/**
 * Entities' Off-cycles, in `db`, written by `author`. Each write that
 * changes one announces it to `publisher`, through the outbox
 * (`announcingRecord`); the seed's, with none, announce nothing.
 */
export function createOffCyclesData(
  db: Kysely<DB>,
  author: Author,
  publisher?: Publisher<EntitiesEvent>,
): OffCyclesData {
  /** Runs `write` as `announcingRecord` says. */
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

    async offCyclePayDateLanding(payGroupId, offCycleId) {
      const input = (
        await loadOffCycleScheduleInputs(
          db,
          offCycleKeyOf(payGroupId, offCycleId),
        )
      )?.input;
      if (!input) return undefined;
      const outcome = calculateOffCycleSchedule(input);
      if (outcome.kind === "unmade") return undefined;
      const payDateAt = input.milestoneSetVersion.milestones.findIndex(
        ({ side }) => side === "pay-date",
      );
      return outcome.schedule.dates[payDateAt]?.landed;
    },
  };

  /**
   * Archives or Restores the Off-cycle `offCycleId`, writing it and its
   * Change only if that changes it, discarding its Draft should it Archive
   * it.
   */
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

/**
 * Takes the Pay group `payGroupId`'s row lock in `trx`, refused while it
 * or its Legal Entity is Archived, then reads its Off-cycle `offCycleId`,
 * with its version, and the Pay group's Account: `notFound` for an unknown
 * Pay group or an Off-cycle not of it.
 */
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
