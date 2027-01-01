import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

import { isIsoDate } from "./days.ts";
import {
  mostLeaveYearDay,
  offeredMonthsAfterStart,
} from "./leave-year-setting.ts";
import {
  families,
  type fullTimeWeekFields,
  type holidaysFields,
  isFullTimeWeek,
  isStandardDay,
  type leaveYearFields,
  mostTypeNameCharacters,
  policyMessages as messages,
  type standardDayFields,
  type timesheetFields,
  timesheetStates,
  type typeFields,
} from "./policies.ts";
import { readSettings } from "./type-settings/index.ts";
import type { Part, Standing } from "./type-settings/parts.ts";
import { putPart } from "./type-settings/put-part.ts";

/**
 * The browser's copy of the server's checks on a Policy page's forms, for
 * `useInlineChecks`: what's wrong with each field, from what a form would send.
 * The server stays the authority, and says what only it can know, such as
 * whether another Type has the name. `policy-checks.test.ts` checks they agree.
 */
type Sent = Record<string, string>;
type Errors<Names extends readonly string[]> = FieldErrors<Names[number]>;

const among = (known: readonly string[], value: string | undefined) =>
  value !== undefined && known.includes(value);

/** A whole number as it's typed: blank as none, and anything else as no number. */
const whole = (typed = "") =>
  typed.trim() === ""
    ? 0
    : /^\d+$/.test(typed.trim())
      ? Number(typed)
      : Number.NaN;

const isBlank = (...typed: (string | undefined)[]) =>
  typed.every((one = "") => one.trim() === "");

export function checkTypeName({
  typeName = "",
}: Sent): Errors<typeof typeFields> {
  const { length } = typeName.trim();
  if (length === 0) return { typeName: messages.typeName };
  return length > mostTypeNameCharacters
    ? { typeName: messages.shorterTypeName }
    : {};
}

export const checkNewType = (sent: Sent): Errors<typeof typeFields> => ({
  ...checkTypeName(sent),
  ...(!among(families, sent.family) && { family: messages.family }),
});

export function checkLeaveYear({
  from,
  day,
  month,
  months = "",
}: Sent): Errors<typeof leaveYearFields> {
  if (from === "startDate") {
    return months === "" || !offeredMonthsAfterStart.includes(Number(months))
      ? { months: messages.monthsAfterStart }
      : {};
  }
  if (from !== undefined && from !== "date") {
    return { from: messages.leaveYearFrom };
  }
  const isIn = (typed: string | undefined, most: number) => {
    const number = Number(typed);
    return Number.isInteger(number) && number >= 1 && number <= most;
  };
  return {
    ...(!isIn(day, mostLeaveYearDay) && { day: messages.day }),
    ...(!isIn(month, 12) && { month: messages.month }),
  };
}

export function checkHolidays({
  holidays,
  holidaysTypeId,
}: Sent): Errors<typeof holidaysFields> {
  if (!among(["fixed", "floating"], holidays)) {
    return { holidays: messages.holidays };
  }
  return holidays === "floating" && !holidaysTypeId
    ? { holidaysTypeId: messages.holidaysTypeId }
    : {};
}

export function checkTimesheet({
  timesheet,
  timesheetFrom = "",
}: Sent): Errors<typeof timesheetFields> {
  if (!among(timesheetStates, timesheet)) {
    return { timesheet: messages.timesheet };
  }
  return timesheet === "required" && !isIsoDate(timesheetFrom)
    ? { timesheetFrom: messages.timesheetFrom }
    : {};
}

export function checkStandardDay({
  hours,
  minutes,
}: Sent): Errors<typeof standardDayFields> {
  if (isBlank(hours, minutes)) return {};
  return whole(minutes) <= 59 &&
    isStandardDay(whole(hours) * 60 + whole(minutes))
    ? {}
    : { standardDay: messages.standardDay };
}

export function checkFullTimeWeek({
  days,
  hours,
  minutes,
}: Sent): Errors<typeof fullTimeWeekFields> {
  if (isBlank(days, hours, minutes)) return {};
  return whole(minutes) <= 59 &&
    isFullTimeWeek({
      days: whole(days),
      minutes: whole(hours) * 60 + whole(minutes),
    })
    ? {}
    : { fullTimeWeek: messages.fullTimeWeek };
}

/** The id of a rule that has none yet, which only its save needs. */
const noId = () => "new";

/**
 * What's wrong with what a dialog sends for `part` of a Type's settings, over
 * those that stand. It says nothing of settings that have changed since, as
 * only the server sees that.
 */
export function checkPart(
  typeId: string,
  part: Part,
  sent: Sent,
  standing: Standing,
): FieldErrors<string> {
  const put = putPart(typeId, part, sent, standing, noId);
  return !put.ok && put.failure === "invalid" ? put.errors : {};
}

/** The same of a Type's own settings before its Cases are listed, which come next. */
export function checkBeforeCases(sent: Sent): FieldErrors<string> {
  const read = readSettings(sent, noId);
  if (read.ok) return {};
  const errors = { ...read.errors };
  delete errors.cases;
  return errors;
}
