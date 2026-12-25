import { newId, type Author } from "@poc/db";
import { addChange } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { resolveTimesheet, stackOf } from "../lib/effective-policy.ts";
import {
  isStandardDay,
  timesheetLower,
  type Holidays,
  type HolidaysKind,
  type PolicyEntry,
  type Timesheet,
  type TimesheetState,
} from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import { rulesProblem } from "../lib/scheduling.ts";
import { stepsProblem } from "../lib/steps.ts";
import { ulid } from "../lib/ulid.ts";
import {
  beforeCalendarChange,
  recount,
  systemCauses,
} from "./recount.server.ts";
import {
  policyColumns,
  readPoliciesInUse,
  type PolicyRow,
  entryIn,
  readPolicy,
} from "./policies-in-use.server.ts";
import type {
  SetHolidaysResult,
  SetLeaveYearResult,
  SetStandardDayResult,
  SetTimesheetResult,
  WithdrawPolicyTypeResult,
} from "./policies-data.ts";
import {
  allTypes,
  casesStored,
  changeValueOf,
  lockedPolicy,
  policyChangeFields,
  pausersIn,
  protectorsIn,
  schedulingRulesIn,
  schedulingRulesStored,
  stepsIn,
  stepsStored,
  storedSettings,
  tiersStored,
  updatedByOf,
  withdrawnRow,
} from "./policy-rows.server.ts";
import {
  entryRefusal,
  floatingRefusal,
  unitAbove,
} from "./policy-layers.server.ts";
import {
  workersSwitched,
  workersWhoseStandardDayChanges,
} from "./affected-workers.server.ts";
import { recordPolicyStartedCounting } from "./counting-since.server.ts";

/**
 * The writes, inside a transaction, that edit a Policy as `author`, each
 * recording its Change: shared by the single writes and a Policy set up
 * in one go.
 */
export function createPolicyEdits(author: Author) {
  const updatedBy = updatedByOf(author);

  /**
   * Bumps `current`'s version, by the User, and records one Edited Change
   * of it, from `before` to `after`, beside its own fields.
   */
  async function recordPolicyEdit(
    trx: Transaction<DB>,
    current: PolicyRow,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    set: {
      leaveYearMonth?: number | null;
      leaveYearDay?: number | null;
      leaveYearMonthsAfterStart?: number | null;
      holidays?: HolidaysKind | null;
      holidaysTypeId?: string | null;
      timesheet?: TimesheetState | null;
      timesheetFrom?: string | null;
      standardDayMinutes?: number | null;
      fullTimeWeekDays?: number | null;
      fullTimeWeekMinutes?: number | null;
      removed?: boolean;
    } = {},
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
   * The id of the Policy at `country`'s layer, or `accountId`'s in it, in
   * use: as it is, revived from removed by the User with an Edited Change,
   * or added, empty, with its Added Change. Locked until `trx` ends.
   */
  async function policyInUse(
    trx: Transaction<DB>,
    country: Country,
    accountId: string | null,
  ): Promise<string> {
    const current = await trx
      .selectFrom("policies")
      .select(policyColumns)
      .where("country", "=", country)
      .where("accountId", accountId === null ? "is" : "=", accountId)
      .forUpdate()
      .executeTakeFirst();
    if (current) {
      if (current.removed) {
        await recordPolicyEdit(trx, current, {}, {}, { removed: false });
      }
      return current.id;
    }
    const row = await trx
      .insertInto("policies")
      .values({
        id: newId(),
        country,
        accountId,
        createdBy: author,
        updatedBy: author,
      })
      .returning(policyColumns)
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: "policy",
      kind: "added",
      by: author,
      before: null,
      after: policyChangeFields(row),
    });
    return row.id;
  }

  /** What `writeEntry` writes, in `trx`. */
  async function writeEntryIn(
    trx: Transaction<DB>,
    policyId: string,
    typeId: string,
    entry: PolicyEntry,
    today?: string,
  ): Promise<WithdrawPolicyTypeResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (
      entry === "withdrawn" &&
      (current.country === null || current.accountId !== null)
    ) {
      return { ok: false, failure: "notCountryPolicy" };
    }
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
    const protectors = entry === "withdrawn" ? [] : protectorsIn(entry);
    const pausers = (entry === "withdrawn" ? [] : pausersIn(entry)).map(
      (typeId) => ({ typeId, expiryMonths: null }),
    );
    if (!(await allTypes(trx, [...protectors, ...pausers]))) {
      return { ok: false, failure: "typeNotFound" };
    }
    if (
      entry !== "withdrawn" &&
      rulesProblem(schedulingRulesIn(entry)) !== undefined
    ) {
      return { ok: false, failure: "schedulingRulesRefused" };
    }
    const steps = stepsIn(entry);
    if (
      steps &&
      entry !== "withdrawn" &&
      entry.counting.per === "leaveYear" &&
      stepsProblem(entry.counting.allowance, steps.list) !== undefined
    ) {
      return { ok: false, failure: "stepsRefused" };
    }
    const before = await readPoliciesInUse(trx);
    const inherited = unitAbove(before, current, typeId);
    const was = changeValueOf(await entryIn(trx, policyId, typeId), inherited);
    const now = changeValueOf(entry, inherited);
    if (JSON.stringify(was) !== JSON.stringify(now)) {
      const refusal = await entryRefusal(trx, before, current, typeId, entry);
      if (refusal) return refusal;
      const stored =
        entry === "withdrawn" ? withdrawnRow : storedSettings(entry, inherited);
      await trx
        .insertInto("policyTypes")
        .values({ policyId, typeId, ...stored })
        .onConflict((oc) =>
          oc.columns(["policyId", "typeId"]).doUpdateSet(stored),
        )
        .execute();
      await trx
        .deleteFrom("policyTypeProtectors")
        .where("policyId", "=", policyId)
        .where("typeId", "=", typeId)
        .execute();
      if (protectors.length > 0) {
        await trx
          .insertInto("policyTypeProtectors")
          .values(
            protectors.map(({ typeId: protectorTypeId, expiryMonths }) => ({
              policyId,
              typeId,
              protectorTypeId,
              expiryMonths,
            })),
          )
          .execute();
      }
      // Its rule's Tiers, replaced whole, as its protecting Types are.
      await trx
        .deleteFrom("policyTypeTiers")
        .where("policyId", "=", policyId)
        .where("typeId", "=", typeId)
        .execute();
      const tiers = tiersStored(entry, inherited);
      if (tiers.length > 0) {
        await trx
          .insertInto("policyTypeTiers")
          .values(tiers.map((tier) => ({ policyId, typeId, ...tier })))
          .execute();
      }
      // Its Scheduling rules, replaced whole, as its Tiers are.
      await trx
        .deleteFrom("policyTypeSchedulingRules")
        .where("policyId", "=", policyId)
        .where("typeId", "=", typeId)
        .execute();
      const rules = schedulingRulesStored(entry);
      if (rules.length > 0) {
        await trx
          .insertInto("policyTypeSchedulingRules")
          .values(rules.map((rule) => ({ policyId, typeId, ...rule })))
          .execute();
      }
      // Its Cases, replaced whole, as its Scheduling rules are.
      await trx
        .deleteFrom("policyTypeCases")
        .where("policyId", "=", policyId)
        .where("typeId", "=", typeId)
        .execute();
      const cases = casesStored(entry);
      if (cases.length > 0) {
        await trx
          .insertInto("policyTypeCases")
          .values(cases.map((one) => ({ policyId, typeId, ...one })))
          .execute();
      }
      // Its Steps, replaced whole, as its Cases are.
      await trx
        .deleteFrom("policyTypeSteps")
        .where("policyId", "=", policyId)
        .where("typeId", "=", typeId)
        .execute();
      const storedSteps = stepsStored(entry, inherited);
      if (storedSteps.length > 0) {
        await trx
          .insertInto("policyTypeSteps")
          .values(storedSteps.map((step) => ({ policyId, typeId, ...step })))
          .execute();
      }
      await recordPolicyEdit(
        trx,
        current,
        { [typeId]: was },
        { [typeId]: now },
      );
      if (today) {
        await recordPolicyStartedCounting(trx, {
          before,
          after: await readPoliciesInUse(trx),
          policy: current,
          typeId,
          today,
        });
      }
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

  /** What `setLeaveYear` writes, in `trx`. */
  async function setLeaveYearIn(
    trx: Transaction<DB>,
    policyId: string,
    leaveYear: LeaveYear | null,
  ): Promise<SetLeaveYearResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (leaveYear === null && current.country === null) {
      return { ok: false, failure: "leaveYearRequired" };
    }
    const set =
      leaveYear?.from === "startDate"
        ? {
            // The Default Policy's day and month stay beside it, unread, so
            // that the server a deploy behind still reads some.
            leaveYearMonth:
              current.country === null ? current.leaveYearMonth : null,
            leaveYearDay:
              current.country === null ? current.leaveYearDay : null,
            leaveYearMonthsAfterStart: leaveYear.months,
          }
        : {
            leaveYearMonth: leaveYear?.month ?? null,
            leaveYearDay: leaveYear?.day ?? null,
            leaveYearMonthsAfterStart: null,
          };
    if (
      set.leaveYearMonthsAfterStart !== current.leaveYearMonthsAfterStart ||
      set.leaveYearMonth !== current.leaveYearMonth ||
      set.leaveYearDay !== current.leaveYearDay
    ) {
      await recordPolicyEdit(trx, current, {}, {}, set);
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

  /**
   * What `setHolidays` writes, in `trx`, and how many Workers' Time off it
   * Recounted, so the outbox is drained once it commits.
   */
  async function setHolidaysIn(
    trx: Transaction<DB>,
    policyId: string,
    holidays: Holidays | null,
    today: string,
  ): Promise<[SetHolidaysResult, number]> {
    let recounted = 0;
    const current = await lockedPolicy(trx, policyId);
    if (!current) return [{ ok: false, failure: "notFound" }, 0];
    if (holidays?.kind === "floating") {
      const refused = await floatingRefusal(trx, current, holidays.typeId);
      if (refused) return [{ ok: false, failure: refused }, 0];
    }
    const set = {
      holidays: holidays?.kind ?? null,
      holidaysTypeId: holidays?.kind === "floating" ? holidays.typeId : null,
    };
    if (
      set.holidays !== current.holidays ||
      set.holidaysTypeId !== current.holidaysTypeId
    ) {
      const switched = await workersSwitched(trx, current, set);
      await beforeCalendarChange(trx, switched, today);
      await recordPolicyEdit(trx, current, {}, {}, set);
      recounted = await recount(
        trx,
        switched,
        today,
        systemCauses.holidaysSwitched,
      );
    }
    return [{ ok: true, value: await readPolicy(trx, policyId) }, recounted];
  }

  /** What `setTimesheet` writes, in `trx`. */
  async function setTimesheetIn(
    trx: Transaction<DB>,
    policyId: string,
    timesheet: Timesheet | null,
  ): Promise<SetTimesheetResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (timesheet === null && current.country === null) {
      return { ok: false, failure: "timesheetRequired" };
    }
    if (timesheet !== null && current.accountId !== null) {
      const above = stackOf(
        await readPoliciesInUse(trx, current.country as Country),
        { country: current.country!, accountId: null },
      );
      if (timesheetLower(timesheet, resolveTimesheet(above).timesheet)) {
        return { ok: false, failure: "belowCountry" };
      }
    }
    const set = {
      timesheet: timesheet?.state ?? null,
      timesheetFrom: timesheet?.state === "required" ? timesheet.from : null,
    };
    if (
      set.timesheet !== current.timesheet ||
      set.timesheetFrom !== current.timesheetFrom
    ) {
      await recordPolicyEdit(trx, current, {}, {}, set);
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

  /**
   * What `setStandardDay` writes, in `trx`, and how many Workers' Time off
   * it Recounted, so the outbox is drained once it commits.
   */
  async function setStandardDayIn(
    trx: Transaction<DB>,
    policyId: string,
    minutes: number | null,
    today: string,
  ): Promise<[SetStandardDayResult, number]> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return [{ ok: false, failure: "notFound" }, 0];
    if (minutes === null && current.country === null) {
      return [{ ok: false, failure: "standardDayRequired" }, 0];
    }
    if (minutes !== null && !isStandardDay(minutes)) {
      return [{ ok: false, failure: "standardDayOutOfRange" }, 0];
    }
    if (minutes === current.standardDayMinutes) {
      return [{ ok: true, value: await readPolicy(trx, policyId) }, 0];
    }
    const changed = await workersWhoseStandardDayChanges(trx, current, minutes);
    await beforeCalendarChange(
      trx,
      changed.map(({ id }) => id),
      today,
    );
    await recordPolicyEdit(
      trx,
      current,
      {},
      {},
      { standardDayMinutes: minutes },
    );
    let recounted = 0;
    for (const { id, hourlyTypeIds } of changed) {
      recounted += await recount(
        trx,
        [id],
        today,
        systemCauses.standardDayChanged,
        hourlyTypeIds,
      );
    }
    return [{ ok: true, value: await readPolicy(trx, policyId) }, recounted];
  }

  return {
    recordPolicyEdit,
    policyInUse,
    writeEntryIn,
    setLeaveYearIn,
    setHolidaysIn,
    setTimesheetIn,
    setStandardDayIn,
  };
}
