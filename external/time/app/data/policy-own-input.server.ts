/**
 * What an Administrator submits to set what a Policy says for itself,
 * whatever its Types: its Leave year, Holidays, Timesheet, Standard day and
 * Full-time week.
 */
import { z } from "zod";

import { isIsoDate } from "../lib/days";
import {
  mostLeaveYearDay,
  offeredMonthsAfterStart,
} from "../lib/leave-year-setting";
import {
  type FullTimeWeek,
  type Holidays,
  isFullTimeWeek,
  isStandardDay,
  policyMessages as messages,
  type Timesheet,
  timesheetStates,
} from "../lib/policies";

/**
 * What an Administrator submits to set a Policy's Leave year (ADR 0104): on
 * a `day` and `month`, as a form that says no kind means, or whole `months`
 * after each Worker's Start date, of those offered.
 */
export const leaveYearInput = z.discriminatedUnion(
  "from",
  [
    z.object({
      from: z.literal("startDate"),
      // Blank isn't none.
      months: z
        .preprocess(
          (months) => (months === "" ? undefined : months),
          z.coerce.number({ error: messages.monthsAfterStart }),
        )
        .refine((months) => offeredMonthsAfterStart.includes(months), {
          error: messages.monthsAfterStart,
        }),
    }),
    z.object({
      from: z.literal("date").optional(),
      day: z.coerce
        .number({ error: messages.day })
        .int(messages.day)
        .min(1, messages.day)
        .max(mostLeaveYearDay, messages.day),
      month: z.coerce
        .number({ error: messages.month })
        .int(messages.month)
        .min(1, messages.month)
        .max(12, messages.month),
    }),
  ],
  { error: messages.leaveYearFrom },
);

/**
 * What an Administrator submits to set a Policy's Holidays: `fixed`, or
 * `floating` with the id of the Type they're added to.
 */
export const holidaysInput = z
  .object({
    holidays: z.enum(["fixed", "floating"], { error: messages.holidays }),
    holidaysTypeId: z.string().optional(),
  })
  .superRefine(({ holidays, holidaysTypeId }, ctx) => {
    if (holidays === "floating" && !holidaysTypeId) {
      ctx.addIssue({
        code: "custom",
        path: ["holidaysTypeId"],
        message: messages.holidaysTypeId,
      });
    }
  })
  .transform(({ holidays, holidaysTypeId }): Holidays =>
    holidays === "fixed"
      ? { kind: "fixed" }
      : { kind: "floating", typeId: holidaysTypeId! },
  );

/**
 * What an Administrator submits to set a Policy's Timesheet: `off`,
 * `optional`, or `required` with the date it applies from, which may be in
 * the future.
 */
export const timesheetInput = z
  .object({
    timesheet: z.enum(timesheetStates, { error: messages.timesheet }),
    timesheetFrom: z.string().optional(),
  })
  .superRefine(({ timesheet, timesheetFrom }, ctx) => {
    if (timesheet === "required" && !isIsoDate(timesheetFrom ?? "")) {
      ctx.addIssue({
        code: "custom",
        path: ["timesheetFrom"],
        message: messages.timesheetFrom,
      });
    }
  })
  .transform(({ timesheet, timesheetFrom }): Timesheet =>
    timesheet === "required"
      ? { state: "required", from: timesheetFrom! }
      : { state: timesheet },
  );

/**
 * What an Administrator submits to set a Policy's Standard day, as
 * minutes: whole hours and whole minutes up to 59, coming to more than 0
 * and at most 24h, or both blank, `null`, to leave it to the layer above.
 */
export const standardDayInput = z
  .object({
    hours: z.string().optional(),
    minutes: z.string().optional(),
  })
  .transform(({ hours = "", minutes = "" }, ctx): number | null => {
    if (hours.trim() === "" && minutes.trim() === "") return null;
    // Blank as none; anything but a whole number as no number at all.
    const whole = (text: string) =>
      text.trim() === "" ? 0 : /^\d+$/.test(text.trim()) ? Number(text) : NaN;
    const m = whole(minutes);
    const total = whole(hours) * 60 + m;
    if (!(m <= 59) || !isStandardDay(total)) {
      ctx.addIssue({
        code: "custom",
        path: ["standardDay"],
        message: messages.standardDay,
      });
      return z.NEVER;
    }
    return total;
  });

/**
 * What an Administrator submits to set a Policy's Full-time week: days a
 * week, whole from 1 to 7, and hours a week as whole hours and minutes up
 * to 59, more than 0 and at most 24h for each day; or all blank, `null`,
 * to leave both to the layer above.
 */
export const fullTimeWeekInput = z
  .object({
    days: z.string().optional(),
    hours: z.string().optional(),
    minutes: z.string().optional(),
  })
  .transform(
    ({ days = "", hours = "", minutes = "" }, ctx): FullTimeWeek | null => {
      if ([days, hours, minutes].every((text) => text.trim() === "")) {
        return null;
      }
      // Blank as none; anything but a whole number as no number at all.
      const whole = (text: string) =>
        text.trim() === "" ? 0 : /^\d+$/.test(text.trim()) ? Number(text) : NaN;
      const m = whole(minutes);
      const week = { days: whole(days), minutes: whole(hours) * 60 + m };
      if (!(m <= 59) || !isFullTimeWeek(week)) {
        ctx.addIssue({
          code: "custom",
          path: ["fullTimeWeek"],
          message: messages.fullTimeWeek,
        });
        return z.NEVER;
      }
      return week;
    },
  );
