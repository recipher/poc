// A Policy's rows as the database gives them, and the Policies in use read
// from them: one home for what the Policies pages, Workers' Working
// calendars and Holidays switches resolve Effective Policies from.
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  doesNotCount,
  type Accrual,
  type Tier,
  type TierNumber,
  tiersFrom,
  unlimited,
  type Counting,
  type Holidays,
  type HolidaysKind,
  type PolicyEntry,
  type Protector,
  type Timesheet,
  type TimesheetState,
  type Unit,
  type WaitingPeriodSetting,
  type WaitingPeriodUnit,
  type WaitingPeriodVariant,
  type WindowCloseUnit,
} from "../lib/policies.ts";
import type { Policy } from "./policies-data.ts";

/** A `policy_types` row as the database gives it. */
interface PolicyTypeRow {
  typeId: string;
  withdrawn: boolean;
  approval: boolean | null;
  backdating: "none" | "days" | "unlimited" | null;
  backdatingDays: number | null;
  counts: boolean | null;
  unit: Unit | null;
  allowance: string | null;
  allowanceMinutes: number | null;
  carryOverDeficit: boolean;
  arrivalAllowance: string | null;
  arrivalAllowanceMinutes: number | null;
  arrivalAllowanceSeveral: string | null;
  arrivalAllowanceSeveralMinutes: number | null;
  windowOpensWeeks: number | null;
  windowCloses: number | null;
  windowClosesUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
  proRate: boolean | null;
  accrual: Accrual | null;
  pausedBy: string[];
  waitingPeriodLength: number | null;
  waitingPeriodUnit: WaitingPeriodUnit | null;
  waitingPeriodVariant: WaitingPeriodVariant | null;
}

/**
 * A row's Waiting period: none over the layer above where its length is
 * 0, and `null`, left to the layer above, where it has no length.
 */
const waitingPeriodOf = (row: PolicyTypeRow): WaitingPeriodSetting | null =>
  row.waitingPeriodLength === null
    ? null
    : row.waitingPeriodLength === 0
      ? "none"
      : {
          length: row.waitingPeriodLength,
          unit: row.waitingPeriodUnit!,
          variant: row.waitingPeriodVariant!,
        };

/** A `policy_type_protectors` row as the database gives it. */
export interface ProtectorRow {
  policyId: string;
  typeId: string;
  protectorTypeId: string;
  expiryMonths: number | null;
}

/** A `policy_type_tiers` row as the database gives it. */
export interface TierRow {
  policyId: string;
  typeId: string;
  tier: TierNumber;
  cap: string | null;
  capMinutes: number | null;
  noLimit: boolean;
  expiryMonths: number | null;
}

/** The first Tier of a rule stored without one: it carries nothing. */
const noTier: Pick<TierRow, "cap" | "capMinutes" | "noLimit" | "expiryMonths"> =
  { cap: null, capMinutes: null, noLimit: false, expiryMonths: null };

/** A stored amount: `numeric` days or weeks, or whole minutes in hours. */
const amountOf = (
  inHours: boolean,
  days: string | null,
  minutes: number | null,
) => (inHours ? minutes : days === null ? null : Number(days));

/**
 * How a Type counts, from its `policy_types` row, its amounts in its unit:
 * in hours from the minutes columns, else the day (or week) columns. A
 * row counting per Arrival, the one with a Window, always has a unit. A
 * row with no unit leaves it to the layers above, its amounts in whichever
 * columns it set, the unit they came to when it was written (ADR 0086).
 */
function countingOf(
  row: PolicyTypeRow,
  protectors: readonly ProtectorRow[],
  tiers: readonly TierRow[],
): Counting {
  const inHours = row.unit === "hours";
  if (row.windowOpensWeeks !== null) {
    return {
      per: "arrival",
      unit: row.unit!,
      allowance: amountOf(
        inHours,
        row.arrivalAllowance,
        row.arrivalAllowanceMinutes,
      ),
      allowanceForSeveral: amountOf(
        inHours,
        row.arrivalAllowanceSeveral,
        row.arrivalAllowanceSeveralMinutes,
      ),
      window: {
        opensWeeksBefore: row.windowOpensWeeks!,
        closes: { count: row.windowCloses!, unit: row.windowClosesUnit! },
      },
      mostBlocks: row.mostBlocks,
    };
  }
  if (!row.counts) {
    return row.unit === null || row.unit === "weeks"
      ? doesNotCount
      : { ...doesNotCount, unit: row.unit };
  }
  const minutes = inHours || (row.unit === null && row.allowance === null);
  // Its rule's Tiers (ADR 0088): a row with none carries nothing.
  const tierOf = (row: typeof noTier): Tier => ({
    cap: row.noLimit ? unlimited : amountOf(minutes, row.cap, row.capMinutes),
    expiryMonths: row.expiryMonths,
  });
  const first = tiers.find(({ tier }) => tier === 1) ?? noTier;
  const second = tiers.find(({ tier }) => tier === 2);
  return {
    per: "leaveYear",
    ...(row.unit !== null && { unit: inHours ? "hours" : "days" }),
    allowance: amountOf(minutes, row.allowance, row.allowanceMinutes)!,
    carryOver: {
      tiers: tiersFrom(tierOf(first), second && tierOf(second)),
      deficitCarries: row.carryOverDeficit,
      protectedBy: protectorsFromRows(protectors),
    },
    ...(row.proRate !== null && { proRate: row.proRate }),
    ...(row.accrual !== null && { accrual: row.accrual }),
    ...(row.pausedBy.length > 0 && { pausedBy: [...row.pausedBy].sort() }),
    ...(waitingPeriodOf(row) !== null && {
      waitingPeriod: waitingPeriodOf(row),
    }),
  };
}

/**
 * What a Policy says of a Type, from its `policy_types` row and the
 * `policy_type_protectors` rows of its protecting Types and the
 * `policy_type_tiers` rows of its rule's Tiers, read only for a Type that
 * counts per Leave year, by the protecting Type's id. A row with
 * per-Arrival columns counts per Arrival, though it says it doesn't count
 * for the server a deploy behind.
 */
export function entryOf(
  row: PolicyTypeRow,
  protectors: readonly ProtectorRow[],
  tiers: readonly TierRow[],
): PolicyEntry {
  if (row.withdrawn) return "withdrawn";
  return {
    approval: row.approval!,
    backdating:
      row.backdating === "days" ? row.backdatingDays! : row.backdating!,
    counting: countingOf(row, protectors, tiers),
  };
}

/** Protecting Types from their rows, by the protecting Type's id. */
const protectorsFromRows = (rows: readonly ProtectorRow[]): Protector[] =>
  rows
    .map(({ protectorTypeId, expiryMonths }) => ({
      typeId: protectorTypeId,
      expiryMonths,
    }))
    .sort((a, b) => (a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0));

/** A Policy's row as a write locks and reads it. */
export const policyColumns = [
  "id",
  "version",
  "country",
  "accountId",
  "leaveYearMonth",
  "leaveYearDay",
  "holidays",
  "holidaysTypeId",
  "timesheet",
  "timesheetFrom",
  "standardDayMinutes",
  "fullTimeWeekDays",
  "fullTimeWeekMinutes",
  "removed",
] as const;

export type PolicyRow = {
  id: string;
  version: number;
  country: string | null;
  accountId: string | null;
  leaveYearMonth: number | null;
  leaveYearDay: number | null;
  holidays: HolidaysKind | null;
  holidaysTypeId: string | null;
  timesheet: TimesheetState | null;
  timesheetFrom: string | null;
  standardDayMinutes: number | null;
  fullTimeWeekDays: number | null;
  fullTimeWeekMinutes: number | null;
  removed: boolean;
};

/** A Policy's Full-time week, from its row: `null` when it leaves it blank. */
export const fullTimeWeekOf = ({
  fullTimeWeekDays,
  fullTimeWeekMinutes,
}: Pick<PolicyRow, "fullTimeWeekDays" | "fullTimeWeekMinutes">) =>
  fullTimeWeekDays === null || fullTimeWeekMinutes === null
    ? null
    : { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes };

/** A Policy's Holidays, from its row: `null` when it leaves them unset. */
export function holidaysOf({
  holidays,
  holidaysTypeId,
}: Pick<PolicyRow, "holidays" | "holidaysTypeId">): Holidays | null {
  if (holidays === null) return null;
  return holidays === "floating"
    ? { kind: "floating", typeId: holidaysTypeId! }
    : { kind: "fixed" };
}

/** A Policy's Timesheet, from its row: `null` when it leaves it blank. */
export function timesheetOf({
  timesheet,
  timesheetFrom,
}: Pick<PolicyRow, "timesheet" | "timesheetFrom">): Timesheet | null {
  if (timesheet === null) return null;
  return timesheet === "required"
    ? { state: "required", from: timesheetFrom! }
    : { state: timesheet };
}

/**
 * A Policy as its page shows it, from its row, its `policy_types` rows and
 * their `policy_type_protectors` rows.
 */
export function policyOf(
  row: PolicyRow,
  types: readonly PolicyTypeRow[],
  protectors: readonly ProtectorRow[],
  tiers: readonly TierRow[],
): Policy {
  return {
    id: row.id,
    version: row.version,
    country: row.country as Country | null,
    accountId: row.accountId,
    leaveYear:
      row.leaveYearMonth === null || row.leaveYearDay === null
        ? null
        : { day: row.leaveYearDay, month: row.leaveYearMonth },
    entries: Object.fromEntries(
      types.map((type) => [
        type.typeId,
        entryOf(
          type,
          protectors.filter(({ typeId }) => typeId === type.typeId),
          tiers.filter(({ typeId }) => typeId === type.typeId),
        ),
      ]),
    ),
    holidays: holidaysOf(row),
    timesheet: timesheetOf(row),
    standardDay: row.standardDayMinutes,
    fullTimeWeek: fullTimeWeekOf(row),
  };
}

/**
 * Every Policy in use on `db`, the Default among them: what a Worker's
 * Effective Policy is resolved from. With `country`, only the Default and
 * that Country's Policies, all a Worker there's stack is made of.
 */
export async function readPoliciesInUse(
  db: Kysely<DB>,
  country?: Country,
): Promise<Policy[]> {
  const [rows, types, protectors, tiers] = await Promise.all([
    db
      .selectFrom("policies")
      .select(policyColumns)
      .where("removed", "=", false)
      .$if(country !== undefined, (qb) =>
        qb.where((eb) =>
          eb.or([eb("country", "is", null), eb("country", "=", country!)]),
        ),
      )
      .execute(),
    db
      .selectFrom("policyTypes")
      .innerJoin("policies", "policies.id", "policyTypes.policyId")
      .selectAll("policyTypes")
      .where("policies.removed", "=", false)
      .$if(country !== undefined, (qb) =>
        qb.where((eb) =>
          eb.or([
            eb("policies.country", "is", null),
            eb("policies.country", "=", country!),
          ]),
        ),
      )
      .execute(),
    db
      .selectFrom("policyTypeProtectors")
      .innerJoin("policies", "policies.id", "policyTypeProtectors.policyId")
      .selectAll("policyTypeProtectors")
      .where("policies.removed", "=", false)
      .$if(country !== undefined, (qb) =>
        qb.where((eb) =>
          eb.or([
            eb("policies.country", "is", null),
            eb("policies.country", "=", country!),
          ]),
        ),
      )
      .execute(),
    db
      .selectFrom("policyTypeTiers")
      .innerJoin("policies", "policies.id", "policyTypeTiers.policyId")
      .selectAll("policyTypeTiers")
      .where("policies.removed", "=", false)
      .$if(country !== undefined, (qb) =>
        qb.where((eb) =>
          eb.or([
            eb("policies.country", "is", null),
            eb("policies.country", "=", country!),
          ]),
        ),
      )
      .execute(),
  ]);
  return rows.map((row) =>
    policyOf(
      row,
      types.filter(({ policyId }) => policyId === row.id),
      protectors.filter(({ policyId }) => policyId === row.id),
      tiers.filter(({ policyId }) => policyId === row.id),
    ),
  );
}
