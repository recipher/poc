import type { WaitingPeriod } from "../lib/policies.ts";
import type { WaitingPeriodRow } from "../lib/type-settings/waiting-period.ts";

export type WaitingPeriodColumns = WaitingPeriodRow;

export const waitingPeriodFrom = ({
  waitingPeriodLength: length,
  waitingPeriodUnit: unit,
  waitingPeriodVariant: variant,
}: WaitingPeriodColumns): WaitingPeriod | null =>
  length === null || unit === null || variant === null
    ? null
    : { length, unit, variant };

export const waitingPeriodColumns = (
  waitingPeriod: WaitingPeriod | null,
): WaitingPeriodColumns => ({
  waitingPeriodLength: waitingPeriod?.length ?? null,
  waitingPeriodUnit: waitingPeriod?.unit ?? null,
  waitingPeriodVariant: waitingPeriod?.variant ?? null,
});
