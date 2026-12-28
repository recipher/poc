// A Policy's rows as the database gives them, and the Policies in use read
// from them: one home for what the Policies pages, Workers' Working
// calendars and Holidays switches resolve Effective Policies from.
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Selectable, SelectQueryBuilder } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type Holidays,
  type HolidaysKind,
  type PolicyEntry,
  type Timesheet,
  type TimesheetState,
} from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import {
  entryOfRows,
  type TypeColumns,
  type TypeRows,
} from "../lib/type-settings/index.ts";
import type { Policy, TemplateOrigin } from "./policies-data.ts";

/** Whose a row is. */
interface OfType {
  policyId: string;
  typeId: string;
}

/** A `policy_types` row as the database gives it. */
type PolicyTypeRow = TypeColumns & { typeId: string };

/** The rows beside a Policy's `policy_types` rows, each in a table of its own. */
type PolicyTypeRows = {
  [Table in keyof TypeRows["beside"]]: readonly (OfType &
    TypeRows["beside"][Table][number])[];
};

/** Each table's rows that `matches`. */
const rowsWhere = (
  { protectors, tiers, rules, cases, steps }: PolicyTypeRows,
  matches: (row: OfType) => boolean,
): PolicyTypeRows => ({
  protectors: protectors.filter(matches),
  tiers: tiers.filter(matches),
  rules: rules.filter(matches),
  cases: cases.filter(matches),
  steps: steps.filter(matches),
});

/** The tables that hold what a Policy says of its Types. */
type PolicyTypeTable =
  | "policyTypes"
  | "policyTypeProtectors"
  | "policyTypeTiers"
  | "policyTypeSchedulingRules"
  | "policyTypeCases"
  | "policyTypeSteps";

/** Whose rows to read: the Policies', or one's, and all their Types' or one's. */
interface PolicyTypeFilter {
  policy: string | SelectQueryBuilder<DB, "policies", { id: string }>;
  typeId?: string | undefined;
}

/** The rows of `table` that `filter` names. */
async function rowsOf<Table extends PolicyTypeTable>(
  db: Kysely<DB>,
  table: Table,
  { policy, typeId }: PolicyTypeFilter,
) {
  const rows = await db
    // Every one has a `policyId` and a `typeId`, all this asks of it.
    .selectFrom(table as "policyTypes")
    .selectAll()
    .where((eb) =>
      typeof policy === "string"
        ? eb("policyId", "=", policy)
        : eb("policyId", "in", policy),
    )
    .$if(typeId !== undefined, (qb) => qb.where("typeId", "=", typeId!))
    .execute();
  return rows as unknown as Selectable<DB[Table]>[];
}

/** The `policy_types` rows that `filter` names, and all the rows beside them. */
async function readTypeRows(db: Kysely<DB>, filter: PolicyTypeFilter) {
  const [types, protectors, tiers, rules, cases, steps] = await Promise.all([
    rowsOf(db, "policyTypes", filter),
    rowsOf(db, "policyTypeProtectors", filter),
    rowsOf(db, "policyTypeTiers", filter),
    rowsOf(db, "policyTypeSchedulingRules", filter),
    rowsOf(db, "policyTypeCases", filter),
    rowsOf(db, "policyTypeSteps", filter),
  ]);
  return { types, beside: { protectors, tiers, rules, cases, steps } };
}

/** What a Policy says of a Type, from its `policy_types` row and those `beside` it. */
const entryOf = (columns: PolicyTypeRow, beside: PolicyTypeRows): PolicyEntry =>
  entryOfRows({ columns, beside });

/** A Policy's row as a write locks and reads it. */
export const policyColumns = [
  "id",
  "version",
  "country",
  "accountId",
  "leaveYearMonth",
  "leaveYearDay",
  "leaveYearMonthsAfterStart",
  "holidays",
  "holidaysTypeId",
  "timesheet",
  "timesheetFrom",
  "standardDayMinutes",
  "fullTimeWeekDays",
  "fullTimeWeekMinutes",
  "templateCode",
  "templateVersion",
  "templateDealtWith",
  "removed",
] as const;

export type PolicyRow = {
  id: string;
  version: number;
  country: string | null;
  accountId: string | null;
  leaveYearMonth: number | null;
  leaveYearDay: number | null;
  leaveYearMonthsAfterStart: number | null;
  holidays: HolidaysKind | null;
  holidaysTypeId: string | null;
  timesheet: TimesheetState | null;
  timesheetFrom: string | null;
  standardDayMinutes: number | null;
  fullTimeWeekDays: number | null;
  fullTimeWeekMinutes: number | null;
  templateCode: string | null;
  templateVersion: number | null;
  templateDealtWith: number | null;
  removed: boolean;
};

/**
 * When a Policy starts a Leave year, from its row: `null` when it leaves it
 * unset. Months after the Start date win over the day and month the Default
 * Policy keeps beside them (ADR 0104).
 */
export function leaveYearIn({
  leaveYearMonthsAfterStart: months,
  leaveYearDay: day,
  leaveYearMonth: month,
}: Pick<
  PolicyRow,
  "leaveYearMonthsAfterStart" | "leaveYearDay" | "leaveYearMonth"
>): LeaveYear | null {
  if (months !== null) return { from: "startDate", months };
  return day === null || month === null ? null : { day, month };
}

/** A Policy's Full-time week, from its row: `null` when it leaves it blank. */
export const fullTimeWeekOf = ({
  fullTimeWeekDays,
  fullTimeWeekMinutes,
}: Pick<PolicyRow, "fullTimeWeekDays" | "fullTimeWeekMinutes">) =>
  fullTimeWeekDays === null || fullTimeWeekMinutes === null
    ? null
    : { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes };

/** The template a Policy was adopted from, from its row: `null` for none. */
export const templateOf = ({
  templateCode: code,
  templateVersion: version,
}: Pick<
  PolicyRow,
  "templateCode" | "templateVersion"
>): TemplateOrigin | null =>
  code === null || version === null ? null : { code, version };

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
 * the rows `beside` them.
 */
const policyOf = (
  row: PolicyRow,
  types: readonly PolicyTypeRow[],
  beside: PolicyTypeRows,
): Policy => ({
  id: row.id,
  version: row.version,
  country: row.country as Country | null,
  accountId: row.accountId,
  leaveYear: leaveYearIn(row),
  entries: Object.fromEntries(
    types.map((type) => [
      type.typeId,
      entryOf(
        type,
        rowsWhere(beside, ({ typeId }) => typeId === type.typeId),
      ),
    ]),
  ),
  holidays: holidaysOf(row),
  timesheet: timesheetOf(row),
  standardDay: row.standardDayMinutes,
  fullTimeWeek: fullTimeWeekOf(row),
  template: templateOf(row),
  templateDealtWith: row.templateDealtWith,
});

/** The Policy with `id` as its page shows it, removed or not, on `db`. */
export async function readPolicy(db: Kysely<DB>, id: string): Promise<Policy> {
  const [row, { types, beside }] = await Promise.all([
    db
      .selectFrom("policies")
      .select(policyColumns)
      .where("id", "=", id)
      .executeTakeFirstOrThrow(),
    readTypeRows(db, { policy: id }),
  ]);
  return policyOf(row, types, beside);
}

/** What the Policy with `policyId` says of the Type with `typeId`, on `db`. */
export async function entryIn(
  db: Kysely<DB>,
  policyId: string,
  typeId: string,
): Promise<PolicyEntry | undefined> {
  const { types, beside } = await readTypeRows(db, {
    policy: policyId,
    typeId,
  });
  return types[0] && entryOf(types[0], beside);
}

/**
 * Every Policy in use on `db`, the Default among them: what a Worker's
 * Effective Policy is resolved from. With `country`, only the Default and
 * that Country's Policies, all a Worker there's stack is made of.
 *
 * No Policy for a Region is among them, here or in any other read: nothing
 * writes one yet, and the server a deploy behind must never take one for its
 * Country's (ADR 0121, ADR 0012).
 */
export async function readPoliciesInUse(
  db: Kysely<DB>,
  country?: Country,
): Promise<Policy[]> {
  const inUse = db
    .selectFrom("policies")
    .where("removed", "=", false)
    .where("region", "is", null)
    .$if(country !== undefined, (qb) =>
      qb.where((eb) =>
        eb.or([eb("country", "is", null), eb("country", "=", country!)]),
      ),
    );
  const [rows, { types, beside }] = await Promise.all([
    inUse.select(policyColumns).execute(),
    readTypeRows(db, { policy: inUse.select("id") }),
  ]);
  return rows.map((row) => {
    const ofThisPolicy = ({ policyId }: { policyId: string }) =>
      policyId === row.id;
    return policyOf(
      row,
      types.filter(ofThisPolicy),
      rowsWhere(beside, ofThisPolicy),
    );
  });
}
