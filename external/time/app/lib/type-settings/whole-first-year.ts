/**
 * Whether a Type counted per Leave year gives joiners the whole of their
 * first, or leaves it to the layer above, where a form doesn't show it. Only
 * where its Allowance is given upfront: refused with monthly Accrual.
 */
import { type PerLeaveYear, policyMessages as messages } from "../policies.ts";
import { inheritedFlag, type InheritedFlagRow } from "./inherited-flag.ts";
import { ticked } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type WholeFirstYearSlice = Pick<PerLeaveYear, "wholeFirstYear">;

export type WholeFirstYearRow = InheritedFlagRow<"wholeFirstYear">;

const { shown, write, rows, change } = inheritedFlag("wholeFirstYear");

export const wholeFirstYearSetting: Setting<
  WholeFirstYearSlice,
  WholeFirstYearRow
> = {
  form: {
    write,
    read(sent, _context, issue) {
      if (!shown(sent)) return {};
      const wholeFirstYear = ticked(sent, "wholeFirstYear");
      if (wholeFirstYear && sent.accrual === "monthly") {
        issue("wholeFirstYear", messages.wholeFirstYearMonthly);
      }
      return { wholeFirstYear };
    },
  },
  rows,
  change,
};
