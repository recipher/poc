/**
 * Whether what Accrual earns can be taken as it's earned, or only from the
 * next Leave year (ADR 0125). It stays while the Allowance is given upfront,
 * where it means nothing.
 */
import {
  type CanBeTaken,
  canBeTakenChoices,
  type PerLeaveYear,
  policyMessages as messages,
} from "../policies.ts";
import { chosen } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type CanBeTakenSlice = Pick<PerLeaveYear, "canBeTaken">;

export interface CanBeTakenRow {
  canBeTaken: CanBeTaken | null;
}

const said = ({
  canBeTaken,
}: {
  canBeTaken?: CanBeTaken | null | undefined;
}): CanBeTakenSlice => (canBeTaken == null ? {} : { canBeTaken });

export const canBeTakenSetting: Setting<
  CanBeTakenSlice,
  CanBeTakenRow,
  "canBeTaken"
> = {
  form: {
    write: (slice) => said(slice) as Record<string, string>,
    read: (sent, _context, issue) =>
      said({
        canBeTaken: chosen(
          sent,
          "canBeTaken",
          canBeTakenChoices,
          messages.canBeTaken,
          issue,
        ),
      }),
  },
  rows: {
    none: { canBeTaken: null },
    write: ({ canBeTaken = null }) => ({ canBeTaken }),
    read: said,
  },
  change: {
    write: (slice) => ({ ...said(slice) }),
    read: ({ canBeTaken }) =>
      said({
        canBeTaken: canBeTakenChoices.find((choice) => choice === canBeTaken),
      }),
  },
};
