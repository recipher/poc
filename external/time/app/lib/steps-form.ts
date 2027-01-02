/**
 * The fields a Type's Steps (ADR 0105) are sent in, by its form and its
 * Steps' own dialog. Pure and client-safe.
 */
import { amountValues } from "./amount-values.ts";
import type { Step } from "./steps.ts";
import type { Unit } from "./unit-facts.ts";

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

/** The field an error of the Step at `index` comes back under. */
export const stepField = (index: number) => `steps.${index}` as const;
