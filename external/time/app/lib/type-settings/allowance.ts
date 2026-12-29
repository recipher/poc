/** A Type's own Allowance per Leave year, what's given before any Step. */
import { amountValues } from "../amount-values.ts";
import { leaveYearUnitOf, type PerLeaveYear } from "../policies.ts";
import { heldInMinutes, type Unit } from "../unit-facts.ts";
import {
  amountMessage,
  amountRead,
  isAmount,
  storedAmount,
} from "./amounts.ts";
import { typedAmount } from "./sent.ts";
import type { Setting } from "./setting.ts";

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
  unit === null
    ? allowance === null
      ? ("hours" as const)
      : ("days" as const)
    : leaveYearUnitOf(unit);

export const allowanceSetting: Setting<AllowanceSlice, AllowanceRow> = {
  form: {
    write: ({ allowance }, unit) => amountValues("allowance", allowance, unit),
    read(sent, { unit }, issue) {
      const allowance = typedAmount(sent, "allowance", unit);
      const counted = leaveYearUnitOf(unit ?? "days");
      if (!isAmount(allowance, counted)) {
        issue("allowance", amountMessage(counted));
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
      allowance: amountRead(unit, allowance, allowanceMinutes)!,
    }),
  },
  change: {
    write: ({ allowance }, unit) =>
      heldInMinutes(unit)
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
