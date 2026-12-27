/** A Type's own Allowance per Leave year, what's given before any Step. */
import { amountValues } from "../amount-values.ts";
import {
  type PerLeaveYear,
  policyMessages as messages,
  type Unit,
} from "../policies.ts";
import { amountStored, inHalves, inMinutes, storedAmount } from "./amounts.ts";
import { typedAmount } from "./sent.ts";
import { oneOf, type Setting } from "./setting.ts";

export type AllowanceSlice = Pick<PerLeaveYear, "allowance">;

export interface AllowanceRow {
  allowance: string | null;
  allowanceMinutes: number | null;
}

/**
 * The unit a per-Leave-year row's amounts are in: its own, or, left to the
 * layers above, whichever its Allowance was stored in, the unit they came
 * to when it was written (ADR 0086).
 */
export const storedUnitOf = ({
  unit,
  allowance,
}: {
  unit: Unit | null;
  allowance: string | null;
}) =>
  unit === "hours" || (unit === null && allowance === null) ? "hours" : "days";

export const allowanceSetting: Setting<AllowanceSlice, AllowanceRow> = {
  form: {
    owns: oneOf(["allowance", "allowanceMinutes"]),
    write: ({ allowance }, unit) => amountValues("allowance", allowance, unit),
    read(sent, { unit }, issue) {
      const allowance = typedAmount(sent, "allowance", unit);
      const hours = unit === "hours";
      if (!(hours ? inMinutes(allowance) : inHalves(allowance))) {
        issue(
          "allowance",
          hours ? messages.allowanceHours : messages.allowance,
        );
      }
      return { allowance: allowance ?? Number.NaN };
    },
  },
  rows: {
    none: { allowance: null, allowanceMinutes: null },
    write({ allowance }, unit) {
      const { days, minutes } = storedAmount(unit, allowance);
      return { allowance: days, allowanceMinutes: minutes };
    },
    read: ({ allowance, allowanceMinutes }, unit) => ({
      allowance: amountStored(unit, allowance, allowanceMinutes)!,
    }),
  },
  change: {
    write: ({ allowance }, unit) =>
      unit === "hours"
        ? { allowance: null, allowanceMinutes: allowance }
        : { allowance },
    read: ({ allowance, allowanceMinutes }) => ({
      allowance:
        typeof allowanceMinutes === "number"
          ? allowanceMinutes
          : Number(allowance),
    }),
  },
};
