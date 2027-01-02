/** How a Type counts per Arrival (ADR 0083). */
import { amountValues } from "../amount-values.ts";
import {
  type ArrivalUnit,
  arrivalUnits,
  type Counting,
  mostWindowClose,
  mostWindowOpensWeeks,
  policyMessages as messages,
  type WindowCloseUnit,
  windowCloseUnits,
} from "../policies.ts";
import { heldInMinutes } from "../unit-facts.ts";
import {
  amountMessage,
  amountRead,
  isAmount,
  numberOrNull,
  storedAmount,
  wholeIn,
} from "./amounts.ts";
import {
  blocksSent,
  chosen,
  ticked,
  typedAmount,
  typedNumber,
} from "./sent.ts";
import type { Setting } from "./setting.ts";

export type PerArrival = Extract<Counting, { per: "arrival" }>;

export interface ArrivalRow {
  arrivalAllowance: string | null;
  arrivalAllowanceMinutes: number | null;
  arrivalAllowanceSeveral: string | null;
  arrivalAllowanceSeveralMinutes: number | null;
  windowOpensWeeks: number | null;
  windowCloses: number | null;
  windowClosesUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
}

export const arrival: Setting<
  PerArrival,
  ArrivalRow,
  | "arrivalUnit"
  | "arrivalAllowance"
  | "arrivalAllowanceForSeveral"
  | "windowOpensWeeks"
  | "windowCloses"
  | "windowClosesUnit"
  | "mostBlocks"
> = {
  form: {
    write: ({ allowance, allowanceForSeveral, window, mostBlocks }, unit) => ({
      arrivalUnit: unit,
      ...(allowance === null
        ? { noLimit: "on" }
        : amountValues("arrivalAllowance", allowance, unit)),
      ...(allowance !== null &&
        allowanceForSeveral !== null && {
          several: "on",
          ...amountValues(
            "arrivalAllowanceForSeveral",
            allowanceForSeveral,
            unit,
          ),
        }),
      windowOpensWeeks: String(window.opensWeeksBefore),
      windowCloses: String(window.closes.count),
      windowClosesUnit: window.closes.unit,
      ...(mostBlocks !== null && {
        blocksLimited: "on",
        mostBlocks: String(mostBlocks),
      }),
    }),
    read(sent, context, issue) {
      const ownUnit = chosen(
        sent,
        "arrivalUnit",
        arrivalUnits,
        messages.arrivalUnit,
        issue,
      );
      const unit = context.unit ?? ownUnit;
      if (unit === undefined) issue("arrivalUnit", messages.arrivalUnit);
      const allowanceIn = (
        field: "arrivalAllowance" | "arrivalAllowanceForSeveral",
        given: boolean,
      ) => {
        if (!given) return null;
        const amount = typedAmount(sent, field, unit);
        if (!isAmount(amount, unit)) issue(field, amountMessage(unit));
        return amount!;
      };
      const limited = !ticked(sent, "noLimit");
      const allowance = allowanceIn("arrivalAllowance", limited);
      const allowanceForSeveral = allowanceIn(
        "arrivalAllowanceForSeveral",
        limited && ticked(sent, "several"),
      );
      const opensWeeksBefore = typedNumber(sent, "windowOpensWeeks") ?? 0;
      if (!wholeIn(opensWeeksBefore, 0, mostWindowOpensWeeks)) {
        issue("windowOpensWeeks", messages.windowOpensWeeks);
      }
      const closesUnit = chosen(
        sent,
        "windowClosesUnit",
        windowCloseUnits,
        messages.windowClosesUnit,
        issue,
      );
      const closes = typedNumber(sent, "windowCloses");
      if (closesUnit === undefined) {
        issue("windowClosesUnit", messages.windowClosesUnit);
      } else if (!wholeIn(closes, 1, mostWindowClose[closesUnit])) {
        issue("windowCloses", messages.windowCloses);
      }
      return {
        per: "arrival",
        unit: unit as ArrivalUnit,
        allowance,
        allowanceForSeveral,
        window: {
          opensWeeksBefore,
          closes: { count: closes!, unit: closesUnit! },
        },
        mostBlocks: blocksSent(sent, issue),
      };
    },
  },
  rows: {
    none: {
      arrivalAllowance: null,
      arrivalAllowanceMinutes: null,
      arrivalAllowanceSeveral: null,
      arrivalAllowanceSeveralMinutes: null,
      windowOpensWeeks: null,
      windowCloses: null,
      windowClosesUnit: null,
      mostBlocks: null,
    },
    write({ allowance, allowanceForSeveral, window, mostBlocks }, unit) {
      const one = storedAmount(unit, allowance);
      const several = storedAmount(
        unit,
        allowance === null ? null : allowanceForSeveral,
      );
      return {
        arrivalAllowance: one.days,
        arrivalAllowanceMinutes: one.minutes,
        arrivalAllowanceSeveral: several.days,
        arrivalAllowanceSeveralMinutes: several.minutes,
        windowOpensWeeks: window.opensWeeksBefore,
        windowCloses: window.closes.count,
        windowClosesUnit: window.closes.unit,
        mostBlocks,
      };
    },
    read: (row, unit) => ({
      per: "arrival",
      unit: unit as ArrivalUnit,
      allowance: amountRead(
        unit,
        row.arrivalAllowance,
        row.arrivalAllowanceMinutes,
      ),
      allowanceForSeveral: amountRead(
        unit,
        row.arrivalAllowanceSeveral,
        row.arrivalAllowanceSeveralMinutes,
      ),
      window: {
        opensWeeksBefore: row.windowOpensWeeks!,
        closes: { count: row.windowCloses!, unit: row.windowClosesUnit! },
      },
      mostBlocks: row.mostBlocks,
    }),
  },
  change: {
    /**
     * In hours it has its amounts in minutes too, its unit said as days, as
     * Changes have held it from before there were hours. In calendar days
     * it's said as days too, with `unit` beside it, as the server a deploy
     * behind reads any but days as weeks.
     */
    write({ allowance, allowanceForSeveral, window, mostBlocks }, unit) {
      const inHours = heldInMinutes(unit);
      const several = allowance === null ? null : allowanceForSeveral;
      return {
        arrivalUnit: unit === "weeks" ? "weeks" : "days",
        ...(unit === "calendarDays" && { unit }),
        arrivalAllowance: inHours ? null : allowance,
        arrivalAllowanceForSeveral: inHours ? null : several,
        ...(inHours && {
          arrivalAllowanceMinutes: allowance,
          arrivalAllowanceForSeveralMinutes: several,
        }),
        windowOpensWeeks: window.opensWeeksBefore,
        windowCloses: window.closes.count,
        windowClosesUnit: window.closes.unit,
        mostBlocks,
      };
    },
    read({
      unit,
      arrivalUnit,
      arrivalAllowance = null,
      // No default: absent, it isn't in hours, where null is no limit.
      arrivalAllowanceMinutes,
      arrivalAllowanceForSeveral = null,
      arrivalAllowanceForSeveralMinutes = null,
      windowOpensWeeks = null,
      windowCloses = null,
      windowClosesUnit,
      mostBlocks = null,
    }) {
      return {
        per: "arrival",
        ...(arrivalAllowanceMinutes !== undefined
          ? {
              unit: "hours",
              allowance: numberOrNull(arrivalAllowanceMinutes),
              allowanceForSeveral: numberOrNull(
                arrivalAllowanceForSeveralMinutes,
              ),
            }
          : {
              unit:
                unit === "calendarDays"
                  ? unit
                  : arrivalUnit === "days"
                    ? "days"
                    : "weeks",
              allowance: numberOrNull(arrivalAllowance),
              allowanceForSeveral: numberOrNull(arrivalAllowanceForSeveral),
            }),
        window: {
          opensWeeksBefore: Number(windowOpensWeeks),
          closes: {
            count: Number(windowCloses),
            unit:
              windowCloseUnits.find((known) => known === windowClosesUnit) ??
              "years",
          },
        },
        mostBlocks: numberOrNull(mostBlocks),
      };
    },
  },
};
