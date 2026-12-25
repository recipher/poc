/**
 * The fields a Type's Steps (ADR 0105) are sent in, by its form and its
 * Steps' own dialog. Pure and client-safe.
 */
import { type Unit } from "./policies.ts";
import { amountValues } from "./amount-values.ts";
import type { Step, Steps } from "./steps.ts";

/** A Step as a form sends it: its years, months and Allowance as typed. */
export type StepValues = {
  years: string;
  months: string;
  allowance: string;
  allowanceMinutes?: string;
};

/** `step`, its Allowance in `unit`, as it's typed. */
export const stepValuesOf = (
  { months, allowance }: Step,
  unit: Unit,
): StepValues => ({
  years: String(Math.floor(months / 12)),
  months: String(months % 12),
  allowance: "",
  ...amountValues("allowance", allowance, unit),
});

/**
 * The form's fields for a Type's Steps, their Allowances in `unit`: JSON,
 * each as typed, and which Leave year they count from; an empty list for
 * none, as a form without the field is one from before there were Steps
 * (`withStandingSteps`).
 */
export const stepsValues = (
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

/** The field an error of the Step at `index` comes back under. */
export const stepField = (index: number) => `steps.${index}`;
