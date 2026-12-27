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
import {
  amountMessage,
  amountStored,
  isAmount,
  storedAmount,
  wholeIn,
} from "./amounts.ts";
import { blocksSent, numberOrNull } from "./occasion.ts";
import { chosen, ticked, typedAmount, typedNumber } from "./sent.ts";
import { oneOf, type Setting } from "./setting.ts";

export type PerArrival = Extract<Counting, { per: "arrival" }>;

/** Its `policy_types` columns: all `null` where it doesn't count so. */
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

export const arrival: Setting<PerArrival, ArrivalRow> = {
  form: {
    owns: oneOf([
      "arrivalUnit",
      "noLimit",
      "arrivalAllowance",
      "arrivalAllowanceMinutes",
      "several",
      "arrivalAllowanceForSeveral",
      "arrivalAllowanceForSeveralMinutes",
      "windowOpensWeeks",
      "windowCloses",
      "windowClosesUnit",
      "blocksLimited",
      "mostBlocks",
    ]),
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
    /** Its unit is `arrivalUnit` where the form sends no `unit`. */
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
      if (unit === "calendarDays") issue("unit", messages.arrivalUnit);
      /** The Allowance typed in `field`, `null` where the form gives none. */
      const allowanceIn = (field: string, given: boolean) => {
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
      allowance: amountStored(
        unit,
        row.arrivalAllowance,
        row.arrivalAllowanceMinutes,
      ),
      allowanceForSeveral: amountStored(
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
     * Changes have held it from before there were hours.
     */
    write({ allowance, allowanceForSeveral, window, mostBlocks }, unit) {
      const inHours = unit === "hours";
      const several = allowance === null ? null : allowanceForSeveral;
      return {
        arrivalUnit: unit === "weeks" ? "weeks" : "days",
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
              unit: arrivalUnit === "days" ? "days" : "weeks",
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
