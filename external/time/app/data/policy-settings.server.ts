import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { isFullTimeWeek, type PolicyEntry } from "../lib/policies.ts";
import { changeValueOf } from "../lib/type-settings/index.ts";
import { ulid } from "../lib/ulid.ts";
import {
  readPoliciesInUse,
  entryIn,
  readPolicy,
} from "./policies-in-use.server.ts";
import type {
  PoliciesData,
  SetPolicyTypeResult,
  WithdrawPolicyTypeResult,
} from "./policies-data.ts";
import { lockedPolicy } from "./policy-rows.server.ts";
import {
  entryRefusal,
  standingIn,
  unitAbove,
  withEntry,
} from "./policy-layers.server.ts";
import { switchRefusal } from "./calendar-day-switches.server.ts";
import { settingsWithPart } from "./policy-type-parts.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { recordPolicyStartedCounting } from "./counting-since.server.ts";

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
  | "setPolicyTypePart"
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

    setPolicyTypePart(policyId, typeId, part, sent, today) {
      return db.transaction().execute(async (trx) => {
        const current = await lockedPolicy(trx, policyId);
        if (!current) return { ok: false, failure: "notFound" } as const;
        const standing = standingIn(
          await readPoliciesInUse(trx),
          current,
          typeId,
          await entryIn(trx, policyId, typeId),
        );
        const put = settingsWithPart(typeId, part, sent, standing);
        return put.ok
          ? ((await writeEntryIn(
              trx,
              policyId,
              typeId,
              put.settings,
              today,
            )) as SetPolicyTypeResult)
          : put;
      });
    },

    async withdrawPolicyType(policyId, typeId, today) {
      return writeEntry(policyId, typeId, "withdrawn", today);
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
            const refusal =
              (await entryRefusal(trx, before, current, typeId, undefined)) ??
              (await switchRefusal(
                trx,
                before,
                withEntry(before, current, typeId, undefined),
                current,
                typeId,
                today,
              ));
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
              await recordPolicyStartedCounting(trx, {
                before,
                after,
                policy: current,
                typeId,
                today,
              });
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
