// The three columns a Carry-over stores its Policy's Waiting period in
// (ADR 0097, ADR 0098), as `policy_types` has them: its length, unit and
// variant, all null for none.
import type { WaitingPeriod } from "../lib/policies.ts";
import type { WaitingPeriodRow } from "../lib/type-settings/waiting-period.ts";

/** The columns that hold a Waiting period. */
export type WaitingPeriodColumns = WaitingPeriodRow;

/** The Waiting period `columns` hold, `null` where they hold none. */
export const waitingPeriodFrom = ({
  waitingPeriodLength: length,
  waitingPeriodUnit: unit,
  waitingPeriodVariant: variant,
}: WaitingPeriodColumns): WaitingPeriod | null =>
  length === null || unit === null || variant === null
    ? null
    : { length, unit, variant };

/** The columns that hold `waitingPeriod`, all null for none. */
export const waitingPeriodColumns = (
  waitingPeriod: WaitingPeriod | null,
): WaitingPeriodColumns => ({
  waitingPeriodLength: waitingPeriod?.length ?? null,
  waitingPeriodUnit: waitingPeriod?.unit ?? null,
  waitingPeriodVariant: waitingPeriod?.variant ?? null,
});
