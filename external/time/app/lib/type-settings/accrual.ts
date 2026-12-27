/**
 * Whether a Type's Allowance is earned upfront or monthly, and the Types
 * whose Time off pauses it (ADR 0097), a form field for each by
 * `pauserField`. Those stay while it's upfront, where they mean nothing.
 */
import {
  type Accrual,
  accrualChoices,
  pauserField,
  pauserValues,
  type PerLeaveYear,
  policyMessages as messages,
} from "../policies.ts";
import { chosen } from "./sent.ts";
import type { Fields, Setting } from "./setting.ts";

export type AccrualSlice = Pick<PerLeaveYear, "accrual" | "pausedBy">;

export interface AccrualRow {
  accrual: Accrual | null;
  pausedBy: string[];
}

const pauserPrefix = pauserField("");

/** The Types a form ticks as pausing Accrual, by id. */
const pausersSent = (sent: Fields) =>
  Object.keys(sent).flatMap((field) =>
    field.startsWith(pauserPrefix) && sent[field] !== undefined
      ? [field.slice(pauserPrefix.length)]
      : [],
  );

/** `accrual` where it's said, and `pausedBy`, by id, where it lists any. */
const said = (
  accrual: Accrual | null | undefined,
  pausedBy: readonly string[] = [],
) => ({
  ...(accrual && { accrual }),
  ...(pausedBy.length > 0 && { pausedBy: [...pausedBy].sort() }),
});

export const accrualSetting: Setting<AccrualSlice, AccrualRow> = {
  form: {
    owns: (field) =>
      field === "accrual" ||
      field === "pausedBy" ||
      field.startsWith(pauserPrefix),
    write: ({ accrual, pausedBy = [] }) => ({
      ...(accrual && { accrual }),
      ...pauserValues(pausedBy),
    }),
    read: (sent, _context, issue) =>
      said(
        chosen(sent, "accrual", accrualChoices, messages.accrual, issue),
        pausersSent(sent),
      ),
  },
  rows: {
    none: { accrual: null, pausedBy: [] },
    write: ({ accrual = null, pausedBy = [] }) => ({
      accrual,
      // By id, as they're read back, so the same ones write nothing.
      pausedBy: [...pausedBy].sort(),
    }),
    read: ({ accrual, pausedBy }) => said(accrual, pausedBy),
  },
  change: {
    write: ({ accrual, pausedBy }) => said(accrual, pausedBy),
    read: ({ accrual, pausedBy }) => ({
      ...((accrual === "monthly" || accrual === "upfront") && { accrual }),
      ...(Array.isArray(pausedBy) && {
        pausedBy: pausedBy.filter((id): id is string => typeof id === "string"),
      }),
    }),
  },
};
