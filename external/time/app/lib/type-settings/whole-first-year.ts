/**
 * What a Type gives joiners in their first Leave year: a share of the
 * Allowance, the whole of it, or an amount for each full month. One choice,
 * so one that's left to the layer above is left whole.
 */
import { amountValues } from "../amount-values.ts";
import {
  type FirstYearByMonth,
  type PerLeaveYear,
  policyMessages as messages,
} from "../policies.ts";
import type { Unit } from "../unit-facts.ts";
import { amountRead, isAmount, storedAmount } from "./amounts.ts";
import { inheritedFlag, type InheritedFlagRow } from "./inherited-flag.ts";
import { ticked, typedAmount } from "./sent.ts";
import type { Fields, Issue, Setting } from "./setting.ts";

export type FirstYearSlice = Pick<
  PerLeaveYear,
  "wholeFirstYear" | "firstYearByMonth"
>;

export interface FirstYearByMonthRow {
  firstYearMonthAmount: string | null;
  firstYearMonthMinutes: number | null;
  firstYearMost: string | null;
  firstYearMostMinutes: number | null;
}

export type WholeFirstYearRow = InheritedFlagRow<"wholeFirstYear"> &
  FirstYearByMonthRow;

const { shown, write, rows, change } = inheritedFlag("wholeFirstYear");

/** The columns that hold `byMonth`, in `unit`: null for none. */
export function firstYearByMonthColumns(
  byMonth: FirstYearByMonth | undefined,
  unit: Unit,
): FirstYearByMonthRow {
  const amount = storedAmount(unit, byMonth?.amount ?? null);
  const most = storedAmount(unit, byMonth?.most ?? null);
  return {
    firstYearMonthAmount: amount.days,
    firstYearMonthMinutes: amount.minutes,
    firstYearMost: most.days,
    firstYearMostMinutes: most.minutes,
  };
}

/**
 * What `row` holds in `unit`: none where it's in minutes and the unit isn't, or
 * the other way round, as the server a deploy behind leaves it when it changes a
 * Type's. Days and calendar days share columns, so one it switches between those
 * keeps the figures.
 */
export function firstYearByMonthFrom(
  row: FirstYearByMonthRow,
  unit: Unit,
): Pick<PerLeaveYear, "firstYearByMonth"> {
  const amount = amountRead(
    unit,
    row.firstYearMonthAmount,
    row.firstYearMonthMinutes,
  );
  const most = amountRead(unit, row.firstYearMost, row.firstYearMostMinutes);
  return amount === null || most === null
    ? {}
    : { firstYearByMonth: { amount, most } };
}

const monthAmountMessage = (unit: Unit | undefined) =>
  unit === "hours"
    ? messages.firstYearMonthHours
    : unit === "calendarDays"
      ? messages.firstYearMonthCalendarDays
      : messages.firstYearMonthDays;

function byMonthSent(
  sent: Fields,
  unit: Unit | undefined,
  issue: Issue,
): FirstYearByMonth {
  const typed = (field: string) => {
    const amount = typedAmount(sent, field, unit);
    if (!isAmount(amount, unit) || amount === 0) {
      issue(field, monthAmountMessage(unit));
    }
    return amount ?? Number.NaN;
  };
  const amount = typed("firstYearMonthAmount");
  const most = typed("firstYearMost");
  if (most < amount) issue("firstYearMost", messages.firstYearMost);
  return { amount, most };
}

export const wholeFirstYearSetting: Setting<FirstYearSlice, WholeFirstYearRow> =
  {
    form: {
      write: (slice, unit) => ({
        ...write(slice),
        ...(slice.firstYearByMonth && {
          firstYearByMonth: "on",
          ...amountValues(
            "firstYearMonthAmount",
            slice.firstYearByMonth.amount,
            unit,
          ),
          ...amountValues("firstYearMost", slice.firstYearByMonth.most, unit),
        }),
      }),
      read(sent, { unit }, issue) {
        if (!shown(sent)) return {};
        const wholeFirstYear = ticked(sent, "wholeFirstYear");
        const byMonth = ticked(sent, "firstYearByMonth");
        if (wholeFirstYear && byMonth) {
          issue("wholeFirstYear", messages.firstYearChoice);
        }
        if (sent.accrual === "monthly" && (wholeFirstYear || byMonth)) {
          issue(
            "wholeFirstYear",
            byMonth
              ? messages.firstYearByMonthMonthly
              : messages.wholeFirstYearMonthly,
          );
        }
        return {
          wholeFirstYear,
          ...(byMonth && { firstYearByMonth: byMonthSent(sent, unit, issue) }),
        };
      },
    },
    rows: {
      none: { ...rows.none, ...firstYearByMonthColumns(undefined, "days") },
      write: (slice, unit) => ({
        ...rows.write(slice),
        ...firstYearByMonthColumns(slice.firstYearByMonth, unit),
      }),
      read: (row, unit) => ({
        ...rows.read(row),
        ...(row.wholeFirstYear === false && firstYearByMonthFrom(row, unit)),
      }),
    },
    change: {
      write: (slice) => ({
        ...change.write(slice),
        ...(slice.firstYearByMonth && {
          firstYearByMonth: slice.firstYearByMonth,
        }),
      }),
      read(of) {
        const { firstYearByMonth: byMonth } = of;
        const { amount, most } =
          typeof byMonth === "object" && byMonth !== null
            ? (byMonth as Record<string, unknown>)
            : {};
        return {
          ...change.read(of),
          ...(typeof amount === "number" &&
            typeof most === "number" && { firstYearByMonth: { amount, most } }),
        };
      },
    },
  };
