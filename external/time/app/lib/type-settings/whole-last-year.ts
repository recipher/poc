import {
  type PerLeaveYear,
  policyMessages as messages,
  type WholeLastYearFrom,
  wholeLastYearChoices,
} from "../policies.ts";
import { chosen } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type WholeLastYearSlice = Pick<PerLeaveYear, "wholeLastYearFrom">;

export interface WholeLastYearRow {
  wholeLastYearFrom: WholeLastYearFrom | null;
}

const said = ({
  wholeLastYearFrom,
}: Pick<PerLeaveYear, "wholeLastYearFrom">): WholeLastYearSlice =>
  wholeLastYearFrom == null ? {} : { wholeLastYearFrom };

export const wholeLastYearSetting: Setting<
  WholeLastYearSlice,
  WholeLastYearRow,
  "wholeLastYearFrom"
> = {
  form: {
    write: (slice) => said(slice) as Record<string, string>,
    read(sent, _context, issue) {
      const from = chosen(
        sent,
        "wholeLastYearFrom",
        wholeLastYearChoices,
        messages.wholeLastYearFrom,
        issue,
      );
      if (from !== undefined && from !== "off" && sent.accrual === "monthly") {
        issue("wholeLastYearFrom", messages.wholeLastYearMonthly);
      }
      return said({ wholeLastYearFrom: from });
    },
  },
  rows: {
    none: { wholeLastYearFrom: null },
    write: ({ wholeLastYearFrom = null }) => ({ wholeLastYearFrom }),
    read: said,
  },
  change: { write: (slice) => ({ ...said(slice) }), read: said },
};
