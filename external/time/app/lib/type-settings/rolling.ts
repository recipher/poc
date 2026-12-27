/** How a Type counts per Rolling period (ADR 0103). */
import {
  type Counting,
  type DayUnit,
  policyMessages as messages,
} from "../policies.ts";
import {
  mostRollingLength,
  type RollingLengthUnit,
  rollingLengthUnits,
  rollingRuns,
  type RollingRuns,
} from "../rolling-setting.ts";
import { amountValues } from "../amount-values.ts";
import { amountMessage, isAmount, storedAmount, wholeIn } from "./amounts.ts";
import { chosen, ticked, typedAmount, typedNumber } from "./sent.ts";
import { oneOf, type Setting } from "./setting.ts";

export type PerRolling = Extract<Counting, { per: "rolling" }>;

/** Its `policy_types` columns: all `null` where it doesn't count so. */
export interface RollingRow {
  rollingAllowance: string | null;
  rollingAllowanceMinutes: number | null;
  rollingLength: number | null;
  rollingLengthUnit: RollingLengthUnit | null;
  rollingRuns: RollingRuns | null;
  proRate: boolean | null;
}

/**
 * Read back, it always has a unit: the one its amounts are in, which is its
 * own or, left to them, the layers above's.
 */
export const rolling: Setting<PerRolling, RollingRow> = {
  form: {
    owns: oneOf([
      "rollingAllowance",
      "rollingAllowanceMinutes",
      "rollingLength",
      "rollingLengthUnit",
      "rollingRuns",
      "proRate",
    ]),
    write: ({ allowance, length, runs, proRate }, unit) => ({
      ...amountValues("rollingAllowance", allowance, unit),
      rollingLength: String(length.count),
      rollingLengthUnit: length.unit,
      rollingRuns: runs,
      ...(proRate && { proRate: "on" }),
    }),
    read(sent, { unit }, issue) {
      const allowance = typedAmount(sent, "rollingAllowance", unit);
      const count = typedNumber(sent, "rollingLength");
      const lengthUnit = chosen(
        sent,
        "rollingLengthUnit",
        rollingLengthUnits,
        messages.rollingLengthUnit,
        issue,
      );
      const runs = chosen(
        sent,
        "rollingRuns",
        rollingRuns,
        messages.rollingRuns,
        issue,
      );
      if (unit === undefined) issue("unit", messages.unit);
      if (!isAmount(allowance, unit)) {
        issue("rollingAllowance", amountMessage(unit));
      }
      if (lengthUnit === undefined) {
        issue("rollingLengthUnit", messages.rollingLengthUnit);
      } else if (!wholeIn(count, 1, mostRollingLength[lengthUnit])) {
        issue("rollingLength", messages.rollingLength[lengthUnit]);
      }
      if (runs === undefined) issue("rollingRuns", messages.rollingRuns);
      return {
        per: "rolling",
        unit: unit as DayUnit,
        allowance: allowance!,
        length: { count: count!, unit: lengthUnit! },
        runs: runs!,
        proRate: ticked(sent, "proRate"),
      };
    },
  },
  rows: {
    none: {
      rollingAllowance: null,
      rollingAllowanceMinutes: null,
      rollingLength: null,
      rollingLengthUnit: null,
      rollingRuns: null,
      proRate: null,
    },
    write({ allowance, length, runs, proRate }, unit) {
      const { days, minutes } = storedAmount(unit, allowance);
      return {
        rollingAllowance: days,
        rollingAllowanceMinutes: minutes,
        rollingLength: length.count,
        rollingLengthUnit: length.unit,
        rollingRuns: runs,
        proRate,
      };
    },
    read(row, unit) {
      // In whichever column it was written, the unit the layers above came
      // to then (ADR 0086).
      const { rollingAllowance: days, rollingAllowanceMinutes: minutes } = row;
      return {
        per: "rolling",
        unit: unit === "hours" ? "hours" : "days",
        allowance: days === null ? minutes! : Number(days),
        length: { count: row.rollingLength!, unit: row.rollingLengthUnit! },
        runs: row.rollingRuns!,
        proRate: row.proRate!,
      };
    },
  },
  change: {
    /** Its own unit only where it sets one, its amount in minutes in hours. */
    write: (setting, unit) => ({
      rolling: {
        ...(setting.unit && { unit: setting.unit }),
        ...(unit === "hours"
          ? { allowanceMinutes: setting.allowance }
          : { allowance: setting.allowance }),
        length: { count: setting.length.count, unit: setting.length.unit },
        runs: setting.runs,
        proRate: setting.proRate,
      },
    }),
    read(change) {
      const { allowance, allowanceMinutes, length, runs, proRate } =
        (change.rolling ?? {}) as Record<string, unknown>;
      const { count, unit } = (length ?? {}) as Record<string, unknown>;
      const inHours = typeof allowanceMinutes === "number";
      return {
        per: "rolling",
        unit: inHours ? "hours" : "days",
        allowance: Number(inHours ? allowanceMinutes : allowance),
        length: {
          count: Number(count),
          unit: rollingLengthUnits.find((known) => known === unit) ?? "months",
        },
        runs: rollingRuns.find((known) => known === runs) ?? "backward",
        proRate: proRate === true,
      };
    },
  },
};
