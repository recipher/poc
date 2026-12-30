import { newId, type Author } from "@poc/db";
import { addChange } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type LayerAddress,
  resolveTimesheet,
  restsOnAbove,
} from "../lib/effective-policy.ts";
import {
  type Holidays,
  type HolidaysKind,
  isStandardDay,
  type LeaveYearUnit,
  perYearOf,
  type PolicyEntry,
  type Timesheet,
  timesheetLower,
  type TimesheetState,
} from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import {
  inWholeDays,
  rulesProblem,
  withoutOrphanedNotice,
} from "../lib/scheduling.ts";
import { inOrderOfService, stepsProblem } from "../lib/steps.ts";
import { changeValueOf, rowsOfEntry } from "../lib/type-settings/index.ts";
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
  TemplateOrigin,
  WithdrawPolicyTypeResult,
} from "./policies-data.ts";
import {
  allTypes,
  atLayer,
  lockedPolicy,
  lockedUnderAbove,
  policyChangeFields,
  storeEntry,
  updatedByOf,
} from "./policy-rows.server.ts";
import {
  countryOf,
  entryRefusal,
  floatingRefusal,
  layersAbove,
  unitAbove,
  firstYearByMonthMonthlyIn,
  wholeFirstYearMonthlyIn,
  wholeLastYearMonthlyIn,
  withEntry,
} from "./policy-layers.server.ts";
import {
  workersSwitched,
  workersWhoseStandardDayChanges,
} from "./affected-workers.server.ts";
import { countingAgain } from "./switched-recounts.server.ts";
import { recordPolicyStartedCounting } from "./counting-since.server.ts";

function withWholeDayRules(
  entry: PolicyEntry,
  inherited: LeaveYearUnit,
): PolicyEntry {
  const perYear = entry === "withdrawn" ? undefined : perYearOf(entry);
  if (
    entry === "withdrawn" ||
    !perYear?.schedulingRules ||
    (perYear.unit ?? inherited) !== "calendarDays"
  ) {
    return entry;
  }
  return {
    ...entry,
    counting: {
      ...perYear,
      schedulingRules: inWholeDays(perYear.schedulingRules),
    },
  };
}

export function createPolicyEdits(author: Author) {
  const updatedBy = updatedByOf(author);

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
      templateCode?: string | null;
      templateVersion?: number | null;
      templateDealtWith?: number | null;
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

  async function policyInUse(
    trx: Transaction<DB>,
    { country, region, accountId }: LayerAddress<Country>,
    template?: TemplateOrigin,
  ): Promise<string> {
    const from = {
      templateCode: template?.code ?? null,
      templateVersion: template?.version ?? null,
      templateDealtWith: null,
    };
    const current = await trx
      .selectFrom("policies")
      .select(policyColumns)
      .where(atLayer({ country, region, accountId }))
      .forUpdate()
      .executeTakeFirst();
    if (current) {
      if (current.removed || template) {
        await recordPolicyEdit(
          trx,
          current,
          {},
          {},
          { ...from, removed: false },
        );
      }
      return current.id;
    }
    const row = await trx
      .insertInto("policies")
      .values({
        id: newId(),
        country,
        region,
        accountId,
        ...from,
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

  async function writeEntryIn(
    trx: Transaction<DB>,
    policyId: string,
    typeId: string,
    given: PolicyEntry,
    today: string,
  ): Promise<WithdrawPolicyTypeResult> {
    // Its amounts, or those of the Policies below, are in the unit the
    // layers above come to, and its Carry-over may have to be enough for when
    // they let its leave be taken, so those stay as they are until this commits.
    const current = restsOnAbove(given)
      ? await lockedUnderAbove(trx, policyId)
      : await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (
      given === "withdrawn" &&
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
    const perYear = given === "withdrawn" ? undefined : perYearOf(given);
    if (
      !(await allTypes(trx, [
        ...(perYear?.carryOver.protectedBy ?? []).map(({ typeId }) => typeId),
        ...(perYear?.pausedBy ?? []),
      ]))
    ) {
      return { ok: false, failure: "typeNotFound" };
    }
    if (
      rulesProblem(withoutOrphanedNotice(perYear?.schedulingRules ?? [])) !==
      undefined
    ) {
      return { ok: false, failure: "schedulingRulesRefused" };
    }
    if (
      perYear?.steps &&
      stepsProblem(perYear.allowance, inOrderOfService(perYear.steps.list)) !==
        undefined
    ) {
      return { ok: false, failure: "stepsRefused" };
    }
    const before = await readPoliciesInUse(trx);
    const inherited = unitAbove(before, current, typeId);
    const entry = withWholeDayRules(given, inherited);
    // One a layer above made monthly since keeps it, as its other parts, which
    // each save the rest as it stands, are still saved.
    const after = withEntry(before, current, typeId, entry);
    const newlyMonthly = (monthlyIn: typeof wholeFirstYearMonthlyIn) =>
      monthlyIn(after, current, typeId) && !monthlyIn(before, current, typeId);
    if (newlyMonthly(wholeFirstYearMonthlyIn)) {
      return { ok: false, failure: "wholeFirstYearMonthly" };
    }
    if (newlyMonthly(firstYearByMonthMonthlyIn)) {
      return { ok: false, failure: "firstYearByMonthMonthly" };
    }
    if (newlyMonthly(wholeLastYearMonthlyIn)) {
      return { ok: false, failure: "wholeLastYearMonthly" };
    }
    const was = changeValueOf(await entryIn(trx, policyId, typeId), inherited);
    const now = changeValueOf(entry, inherited);
    if (JSON.stringify(was) !== JSON.stringify(now)) {
      const refusal = await entryRefusal(trx, before, current, typeId, entry);
      if (refusal) return refusal;
      await countingAgain(
        trx,
        {
          before,
          after,
          policy: current,
          typeId,
          today,
        },
        () =>
          storeEntry(trx, { policyId, typeId }, rowsOfEntry(entry, inherited)),
      );
      await recordPolicyEdit(
        trx,
        current,
        { [typeId]: was },
        { [typeId]: now },
      );
      await recordPolicyStartedCounting(trx, {
        before,
        after: await readPoliciesInUse(trx),
        policy: current,
        typeId,
        today,
      });
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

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

  async function setHolidaysIn(
    trx: Transaction<DB>,
    policyId: string,
    holidays: Holidays | null,
    today: string,
  ): Promise<SetHolidaysResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (holidays?.kind === "floating") {
      const refused = await floatingRefusal(trx, current, holidays.typeId);
      if (refused) return { ok: false, failure: refused };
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
      await recount(trx, switched, today, systemCauses.holidaysSwitched);
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
  }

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
      const above = layersAbove(
        await readPoliciesInUse(trx, countryOf(current)),
        current,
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

  async function setStandardDayIn(
    trx: Transaction<DB>,
    policyId: string,
    minutes: number | null,
    today: string,
  ): Promise<SetStandardDayResult> {
    const current = await lockedPolicy(trx, policyId);
    if (!current) return { ok: false, failure: "notFound" };
    if (minutes === null && current.country === null) {
      return { ok: false, failure: "standardDayRequired" };
    }
    if (minutes !== null && !isStandardDay(minutes)) {
      return { ok: false, failure: "standardDayOutOfRange" };
    }
    if (minutes === current.standardDayMinutes) {
      return { ok: true, value: await readPolicy(trx, policyId) };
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
    for (const { id, hourlyTypeIds } of changed) {
      await recount(
        trx,
        [id],
        today,
        systemCauses.standardDayChanged,
        hourlyTypeIds,
      );
    }
    return { ok: true, value: await readPolicy(trx, policyId) };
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
