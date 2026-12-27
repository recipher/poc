// A Waiting period's three columns (ADR 0097, ADR 0098), as
// `policy_types` and `carry_overs` both hold them: its length, unit and
// variant, all null for none.

import type {
  WaitingPeriod,
  WaitingPeriodUnit,
  WaitingPeriodVariant,
} from "../lib/policies.ts";

/** The columns that hold a Waiting period. */
export interface WaitingPeriodColumns {
  waitingPeriodLength: number | null;
  waitingPeriodUnit: WaitingPeriodUnit | null;
  waitingPeriodVariant: WaitingPeriodVariant | null;
}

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
