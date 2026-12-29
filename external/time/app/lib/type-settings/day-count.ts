/**
 * Which days a Type in calendar days counts, its Day count (ADR 0119), for
 * any way of counting that may be in them. Each Policy that sets the Type
 * sets it: one that says none counts every day, whatever the layers above
 * say, though its unit is left to them.
 */
import { type IsoWeekday, isoWeekdays } from "@poc/ui/lib/working-weeks";

import {
  type CountedIn,
  type DayCount,
  dayCountChoices,
  dayCountColumns,
  type DayCountColumns,
  dayCountField,
  dayCountFrom,
  dayCountOf,
  everyDayCounts,
  usualRestDay,
} from "../day-counts.ts";
import { policyMessages as messages } from "../policies.ts";
import type { Unit } from "../unit-facts.ts";
import { chosen, typedNumber } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type DayCountSlice = Pick<CountedIn, "dayCount">;

export type DayCountRow = DayCountColumns;

/** `slice`'s Day count in `unit`, nothing in any but calendar days. */
const said = ({ dayCount }: DayCountSlice, unit: Unit) =>
  dayCountOf({ unit, dayCount });

/** Whether `value`, as a form or a Change holds it, is a weekday. */
const isWeekday = (value: unknown): value is IsoWeekday =>
  isoWeekdays.some((known) => known === value);

export const dayCountSetting: Setting<DayCountSlice, DayCountRow> = {
  form: {
    write(slice, unit) {
      const dayCount = said(slice, unit);
      if (dayCount === undefined) return {};
      return {
        dayCount: dayCount.days,
        ...("restDay" in dayCount && { restDay: String(dayCount.restDay) }),
      };
    },
    /** Sent in any other unit, it's not said. */
    read(sent, { unit }, issue) {
      if (unit !== "calendarDays") return {};
      const days = chosen(
        sent,
        "dayCount",
        dayCountChoices,
        messages.dayCount,
        issue,
      );
      if (days !== "exceptHolidaysAndRestDay") {
        return dayCountField(days && { days });
      }
      const restDay = typedNumber(sent, "restDay") ?? usualRestDay;
      if (!isWeekday(restDay)) {
        issue("restDay", messages.restDay);
        return {};
      }
      return { dayCount: { days, restDay } };
    },
  },
  rows: {
    none: dayCountColumns(undefined),
    write: (slice, unit) => dayCountColumns(said(slice, unit)),
    read: (row) => dayCountField(dayCountFrom(row)),
  },
  change: {
    /** Every day goes unsaid, as in a Change from before there was one. */
    write: (slice, unit) => ({ ...dayCountField(said(slice, unit)) }),
    read: ({ dayCount }) => dayCountField(dayCountIn(dayCount)),
  },
};

/** The Day count a Change holds, nothing where it holds none. */
function dayCountIn(value: unknown): DayCount | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { days, restDay } = value as Record<string, unknown>;
  if (days === "exceptHolidays") return { days };
  if (days === "exceptHolidaysAndRestDay" && isWeekday(restDay)) {
    return { days, restDay };
  }
  return everyDayCounts;
}
