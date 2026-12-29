/**
 * A Type's Steps (ADR 0105), their Allowances in the Type's unit. A form
 * sends them as JSON in `steps`, each as typed, with an
 * error of one said under its line (`stepField`).
 */
import {
  amountText,
  type LeaveYearUnit,
  leaveYearUnitOf,
  type PerLeaveYear,
  policyMessages as messages,
} from "../policies.ts";
import {
  defaultStepsCountFrom,
  inOrderOfService,
  type Step,
  type Steps,
  type StepsCountFrom,
  stepsCountFrom,
  stepsProblem,
} from "../steps.ts";
import { stepField, stepValuesOf } from "../steps-form.ts";
import { serviceText } from "../steps-text.ts";
import { heldInMinutes, type Unit } from "../unit-facts.ts";
import {
  amountMessage,
  amountRead,
  isAmount,
  storedAmount,
} from "./amounts.ts";
import { chosen, typedAmount, typedNumber } from "./sent.ts";
import type { Fields, Issue, Setting } from "./setting.ts";

export type StepsSlice = Pick<PerLeaveYear, "steps">;

export interface StepsRow {
  stepsCountFrom: StepsCountFrom | null;
  /** Its `policy_type_steps`. */
  steps: readonly {
    months: number;
    allowance: string | null;
    allowanceMinutes: number | null;
  }[];
}

/**
 * The form's fields for a Type's Steps, their Allowances in `unit`: JSON,
 * each as typed, and which Leave year they count from; an empty list for
 * none.
 */
const stepsValues = (
  steps: Steps | undefined,
  unit: Unit,
): Record<string, string> =>
  steps
    ? {
        steps: JSON.stringify(
          steps.list.map((step) => stepValuesOf(step, unit)),
        ),
        stepsCountFrom: steps.countFrom,
      }
    : { steps: "[]" };

const stepFields = ["years", "months", "allowance", "allowanceMinutes"];

/** A Step as a form sends it: each field typed, or not sent. */
const isStepSent = (step: unknown): step is Fields =>
  typeof step === "object" &&
  step !== null &&
  !Array.isArray(step) &&
  stepFields.every((field) => {
    const value = (step as Record<string, unknown>)[field];
    return value === undefined || typeof value === "string";
  });

/**
 * The Steps a form sends: none when it sends none, or `undefined` when they
 * aren't a list of Steps, whatever's typed in each.
 */
function stepsSent({ steps: sent }: Fields): Fields[] | undefined {
  if (sent === undefined || sent === "") return [];
  try {
    const parsed: unknown = JSON.parse(sent);
    return Array.isArray(parsed) && parsed.every(isStepSent)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

/** Whole months of service typed as years and months, `NaN` for anything else. */
function monthsTyped(step: Fields) {
  const years = typedNumber(step, "years") ?? 0;
  const months = typedNumber(step, "months") ?? 0;
  return [years, months].every((part) => Number.isInteger(part) && part >= 0)
    ? years * 12 + months
    : Number.NaN;
}

/**
 * What's wrong with `steps` over the Type's own `allowance`: an amount that
 * isn't one, a Length of service out of range or used twice, or a Step that
 * gives no more than the one before it in order of service. Where that's
 * the Allowance itself, it's said of `allowance` too, for the Type's own
 * dialog, which has no lines.
 */
function stepsIssues(
  steps: readonly Step[],
  allowance: number | undefined,
  unit: LeaveYearUnit,
  issue: Issue,
) {
  const wrong = steps.flatMap((step, index) =>
    isAmount(step.allowance, unit) ? [] : [index],
  );
  for (const index of wrong) issue(stepField(index), amountMessage(unit));
  // An Allowance that isn't one is refused itself.
  if (wrong.length > 0 || !isAmount(allowance, unit)) return;
  const problem = stepsProblem(allowance!, steps);
  if (!problem) return;
  const line = (message: string) => issue(stepField(problem.index), message);
  const { months, allowance: gives } = steps[problem.index]!;
  if (problem.reason === "months") return line(messages.stepMonths);
  if (problem.reason === "repeated") {
    return line(`There’s already a Step at ${serviceText(months)}`);
  }
  const ordered = inOrderOfService(steps);
  const before = ordered[ordered.indexOf(steps[problem.index]!) - 1];
  line(
    `More than the ${amountText(before?.allowance ?? allowance!, unit)} before it`,
  );
  if (!before) {
    issue(
      "allowance",
      `Give less than its first Step, ${amountText(gives, unit)} at ${serviceText(months)}, or change its Steps first`,
    );
  }
}

export const stepsSetting: Setting<StepsSlice, StepsRow> = {
  form: {
    write: ({ steps }, unit) => stepsValues(steps, unit),
    read(sent, { unit, allowance }, issue) {
      const countFrom = chosen(
        sent,
        "stepsCountFrom",
        stepsCountFrom,
        messages.stepsCountFrom,
        issue,
      );
      const lines = stepsSent(sent);
      if (!lines) {
        issue("steps", messages.steps);
        return {};
      }
      const own = leaveYearUnitOf(unit ?? "days");
      const steps = lines.map((line) => ({
        months: monthsTyped(line),
        allowance: typedAmount(line, "allowance", own) ?? Number.NaN,
      }));
      stepsIssues(steps, allowance, own, issue);
      return steps.length === 0
        ? {}
        : {
            steps: {
              countFrom: countFrom ?? defaultStepsCountFrom,
              list: inOrderOfService(steps),
            },
          };
    },
  },
  rows: {
    none: { stepsCountFrom: null, steps: [] },
    write: ({ steps }, unit) =>
      steps && steps.list.length > 0
        ? {
            stepsCountFrom: steps.countFrom,
            steps: inOrderOfService(steps.list).map((step) => {
              const { days, minutes } = storedAmount(unit, step.allowance);
              return {
                months: step.months,
                allowance: days,
                allowanceMinutes: minutes,
              };
            }),
          }
        : stepsSetting.rows.none,
    /**
     * None where the rows are in the other unit, as the server a deploy
     * behind leaves them when it changes a Type's.
     */
    read(row, unit) {
      const list = row.steps.flatMap((step): Step[] => {
        const allowance = amountRead(
          unit,
          step.allowance,
          step.allowanceMinutes,
        );
        return allowance === null ? [] : [{ months: step.months, allowance }];
      });
      return list.length === 0
        ? {}
        : {
            steps: {
              countFrom: row.stepsCountFrom ?? defaultStepsCountFrom,
              list: inOrderOfService(list),
            },
          };
    },
  },
  change: {
    write: ({ steps }, unit) =>
      steps && steps.list.length > 0
        ? {
            steps: {
              countFrom: steps.countFrom,
              list: inOrderOfService(steps.list).map(
                ({ months, allowance }) => ({
                  months,
                  ...(heldInMinutes(unit)
                    ? { allowanceMinutes: allowance }
                    : { allowance }),
                }),
              ),
            },
          }
        : {},
    read({ steps }) {
      if (typeof steps !== "object" || steps === null) return {};
      const { countFrom, list } = steps as Record<string, unknown>;
      if (!Array.isArray(list)) return {};
      return {
        steps: {
          countFrom:
            stepsCountFrom.find((known) => known === countFrom) ??
            defaultStepsCountFrom,
          list: list.map((step: Record<string, unknown> | null) => ({
            months: Number(step?.months),
            allowance: Number(step?.allowanceMinutes ?? step?.allowance),
          })),
        },
      };
    },
  },
};
