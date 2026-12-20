// A Waiting period's three columns (ADR 0097, ADR 0098), as
// `policy_types` and `carry_overs` both hold them: its length, unit and
// variant, all null for none.

import type {
  WaitingPeriod,
  WaitingPeriodSetting,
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

/**
 * A Policy layer's Waiting period setting from its row's `columns`: none
 * over the layer above where its length is 0, and `null`, left to the
 * layer above, where it has no length.
 */
export const waitingPeriodSettingFrom = (
  columns: WaitingPeriodColumns,
): WaitingPeriodSetting | null =>
  columns.waitingPeriodLength === 0 ? "none" : waitingPeriodFrom(columns);

/**
 * The columns that hold a Policy layer's Waiting period `setting`: none
 * over the layer above as a length of 0, and one left to the layer above
 * as all null.
 */
export const waitingPeriodSettingColumns = (
  setting: WaitingPeriodSetting | null,
): WaitingPeriodColumns =>
  setting === "none"
    ? { ...waitingPeriodColumns(null), waitingPeriodLength: 0 }
    : waitingPeriodColumns(setting);
