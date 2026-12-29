import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { inheritsAmountsUnit } from "../lib/effective-policy.ts";
import { isFullTimeWeek } from "../lib/policies.ts";
import { todayOf } from "../lib/today.server.ts";
import { changeValueOf } from "../lib/type-settings/index.ts";
import { ulid } from "../lib/ulid.ts";
import {
  readPoliciesInUse,
  entryIn,
  readPolicy,
} from "./policies-in-use.server.ts";
import type { PoliciesData, SetPolicyTypeResult } from "./policies-data.ts";
import { lockedPolicy, lockedUnderAbove } from "./policy-rows.server.ts";
import {
  entryRefusal,
  standingIn,
  unitAbove,
  withEntry,
} from "./policy-layers.server.ts";
import { countingAgain } from "./switched-recounts.server.ts";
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

  return {
    setPolicyType(policyId, typeId, settings, today, inheritedUnit) {
      return writeThenDrain(db, publisher, async (trx) => {
        if (inheritedUnit && inheritsAmountsUnit(settings)) {
          const current = await lockedUnderAbove(trx, policyId);
          if (!current) return { ok: false, failure: "notFound" } as const;
          const policies = await readPoliciesInUse(trx);
          if (unitAbove(policies, current, typeId) !== inheritedUnit) {
            return { ok: false, failure: "changed" } as const;
          }
        }
        // Settings are never a withdrawal, so never refused as one.
        return (await writeEntryIn(
          trx,
          policyId,
          typeId,
          settings,
          today,
        )) as SetPolicyTypeResult;
      });
    },

    setPolicyTypePart(policyId, typeId, part, sent, today) {
      return writeThenDrain(db, publisher, async (trx) => {
        // Whether it leaves its unit to the layers above isn't known until
        // it's put into what stands, which needs its own Policy locked.
        const current = await lockedUnderAbove(trx, policyId);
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
      return writeThenDrain(db, publisher, (trx) =>
        writeEntryIn(trx, policyId, typeId, "withdrawn", today),
      );
    },

    clearPolicyType(policyId, typeId, today) {
      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<SetPolicyTypeResult> => {
          // The Policies below that leave its unit above then take it from
          // the layers over this one.
          const current = await lockedUnderAbove(trx, policyId);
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
            await countingAgain(
              trx,
              {
                before,
                after: withEntry(before, current, typeId, undefined),
                policy: current,
                typeId,
                today: today ?? todayOf(),
              },
              async () => {
                await trx
                  .deleteFrom("policyTypes")
                  .where("policyId", "=", policyId)
                  .where("typeId", "=", typeId)
                  .execute();
              },
            );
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
        },
      );
    },

    setLeaveYear(policyId, leaveYear) {
      return writeThenDrain(db, publisher, (trx) =>
        setLeaveYearIn(trx, policyId, leaveYear),
      );
    },

    async setHolidays(policyId, holidays, today) {
      return writeThenDrain(db, publisher, (trx) =>
        setHolidaysIn(trx, policyId, holidays, today),
      );
    },

    setTimesheet(policyId, timesheet) {
      return writeThenDrain(db, publisher, (trx) =>
        setTimesheetIn(trx, policyId, timesheet),
      );
    },

    async setFullTimeWeek(policyId, fullTimeWeek) {
      if (!ulid.test(policyId)) return { ok: false, failure: "notFound" };
      if (fullTimeWeek !== null && !isFullTimeWeek(fullTimeWeek)) {
        return { ok: false, failure: "fullTimeWeekOutOfRange" };
      }
      return writeThenDrain(db, publisher, async (trx) => {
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
      return writeThenDrain(db, publisher, (trx) =>
        setStandardDayIn(trx, policyId, minutes, today),
      );
    },
  };
}
