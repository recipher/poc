import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { countsPerLeaveYearIn, stackOf } from "../lib/effective-policy.ts";
import { isFullTimeWeek, type PolicyEntry } from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import type {
  PoliciesData,
  SetPolicyTypeResult,
  WithdrawPolicyTypeResult,
} from "./policies-data.ts";
import {
  changeValueOf,
  entryIn,
  lockedPolicy,
  readPolicy,
} from "./policy-rows.server.ts";
import { entryRefusal, unitAbove } from "./policy-layers.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { recordPolicyCountingSince } from "./counting-since.server.ts";

/**
 * The writes of a Policy's settings, as `author`: its Types', its Leave
 * year, Holidays, Timesheet, Standard day and Full-time week. One that
 * Recounts drains the outbox to `publisher` once it commits.
 */
export function createPolicySettingsData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): Pick<
  PoliciesData,
  | "setPolicyType"
  | "withdrawPolicyType"
  | "clearPolicyType"
  | "setLeaveYear"
  | "setHolidays"
  | "setTimesheet"
  | "setFullTimeWeek"
  | "setStandardDay"
> {
  const {
    recordPolicyEdit,
    writeEntryIn,
    setLeaveYearIn,
    setHolidaysIn,
    setTimesheetIn,
    setStandardDayIn,
  } = createPolicyEdits(author);

  /**
   * Sets what the Policy with `policyId` says of the Type with `typeId` to
   * `entry`, its settings or `withdrawn`, by the User, as `setPolicyType`
   * says. Only a Country Policy withdraws.
   */
  function writeEntry(
    policyId: string,
    typeId: string,
    entry: PolicyEntry,
    today?: string,
  ): Promise<WithdrawPolicyTypeResult> {
    return db
      .transaction()
      .execute((trx) => writeEntryIn(trx, policyId, typeId, entry, today));
  }

  return {
    setPolicyType(policyId, typeId, settings, today) {
      // Settings are never a withdrawal, so never refused as one.
      return writeEntry(
        policyId,
        typeId,
        settings,
        today,
      ) as Promise<SetPolicyTypeResult>;
    },

    async withdrawPolicyType(policyId, typeId) {
      return writeEntry(policyId, typeId, "withdrawn");
    },

    clearPolicyType(policyId, typeId, today) {
      return db
        .transaction()
        .execute(async (trx): Promise<SetPolicyTypeResult> => {
          const current = await lockedPolicy(trx, policyId);
          if (!current) return { ok: false, failure: "notFound" };
          if (!ulid.test(typeId)) return { ok: false, failure: "typeNotFound" };
          const was = await entryIn(trx, policyId, typeId);
          if (was !== undefined) {
            // Share-locked, as a write of it is, so this and a Policy's
            // Holidays floating into it wait for each other.
            await trx
              .selectFrom("types")
              .select("id")
              .where("id", "=", typeId)
              .forShare()
              .execute();
            const before = await readPoliciesInUse(trx);
            const refusal = await entryRefusal(
              trx,
              before,
              current,
              typeId,
              undefined,
            );
            if (refusal) return refusal;
            await trx
              .deleteFrom("policyTypes")
              .where("policyId", "=", policyId)
              .where("typeId", "=", typeId)
              .execute();
            const after = await readPoliciesInUse(trx);
            await recordPolicyEdit(
              trx,
              current,
              {
                [typeId]: changeValueOf(was, unitAbove(after, current, typeId)),
              },
              { [typeId]: null },
            );
            if (today) {
              const placed = {
                country: current.country ?? "",
                accountId: current.accountId,
              };
              if (
                !countsPerLeaveYearIn(stackOf(before, placed), typeId) &&
                countsPerLeaveYearIn(stackOf(after, placed), typeId)
              ) {
                await recordPolicyCountingSince(trx, current.id, typeId, today);
              }
            }
          }
          return { ok: true, value: await readPolicy(trx, policyId) };
        });
    },

    setLeaveYear(policyId, leaveYear) {
      return db
        .transaction()
        .execute((trx) => setLeaveYearIn(trx, policyId, leaveYear));
    },

    async setHolidays(policyId, holidays, today) {
      const [result, recounted] = await db
        .transaction()
        .execute((trx) => setHolidaysIn(trx, policyId, holidays, today));
      if (recounted > 0) await drainAfterWrite(db, publisher);
      return result;
    },

    setTimesheet(policyId, timesheet) {
      return db
        .transaction()
        .execute((trx) => setTimesheetIn(trx, policyId, timesheet));
    },

    async setFullTimeWeek(policyId, fullTimeWeek) {
      if (!ulid.test(policyId)) return { ok: false, failure: "notFound" };
      if (fullTimeWeek !== null && !isFullTimeWeek(fullTimeWeek)) {
        return { ok: false, failure: "fullTimeWeekOutOfRange" };
      }
      return db.transaction().execute(async (trx) => {
        const current = await lockedPolicy(trx, policyId);
        if (!current) return { ok: false, failure: "notFound" } as const;
        const set = {
          fullTimeWeekDays: fullTimeWeek?.days ?? null,
          fullTimeWeekMinutes: fullTimeWeek?.minutes ?? null,
        };
        if (
          set.fullTimeWeekDays !== current.fullTimeWeekDays ||
          set.fullTimeWeekMinutes !== current.fullTimeWeekMinutes
        ) {
          await recordPolicyEdit(trx, current, {}, {}, set);
        }
        return { ok: true, value: await readPolicy(trx, policyId) } as const;
      });
    },

    async setStandardDay(policyId, minutes, today) {
      if (!ulid.test(policyId)) return { ok: false, failure: "notFound" };
      const [result, recounted] = await db
        .transaction()
        .execute((trx) => setStandardDayIn(trx, policyId, minutes, today));
      if (recounted > 0) await drainAfterWrite(db, publisher);
      return result;
    },
  };
}
