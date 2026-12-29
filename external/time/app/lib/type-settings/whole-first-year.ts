/**
 * Whether a Type counted per Leave year gives joiners the whole of their
 * first, or leaves it to the layer above, where a form doesn't show it. Only
 * where its Allowance is given upfront: refused with monthly Accrual.
 */
import { type PerLeaveYear, policyMessages as messages } from "../policies.ts";
import { ticked } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type WholeFirstYearSlice = Pick<PerLeaveYear, "wholeFirstYear">;

export interface WholeFirstYearRow {
  wholeFirstYear: boolean | null;
}

const said = (wholeFirstYear: unknown) =>
  typeof wholeFirstYear === "boolean" ? { wholeFirstYear } : {};

export const wholeFirstYearSetting: Setting<
  WholeFirstYearSlice,
  WholeFirstYearRow
> = {
  form: {
    write: ({ wholeFirstYear }) => ({
      ...(wholeFirstYear != null && { wholeFirstYearShown: "on" }),
      ...(wholeFirstYear && { wholeFirstYear: "on" }),
    }),
    read(sent, _context, issue) {
      if (!ticked(sent, "wholeFirstYearShown")) return {};
      const wholeFirstYear = ticked(sent, "wholeFirstYear");
      if (wholeFirstYear && sent.accrual === "monthly") {
        issue("wholeFirstYear", messages.wholeFirstYearMonthly);
      }
      return { wholeFirstYear };
    },
  },
  rows: {
    none: { wholeFirstYear: null },
    write: ({ wholeFirstYear = null }) => ({ wholeFirstYear }),
    read: ({ wholeFirstYear }) => said(wholeFirstYear),
  },
  change: {
    write: ({ wholeFirstYear }) => said(wholeFirstYear),
    read: ({ wholeFirstYear }) => said(wholeFirstYear),
  },
};
