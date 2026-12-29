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

interface OfType {
  policyId: string;
  typeId: string;
}

type PolicyTypeRow = TypeColumns & { typeId: string };

type PolicyTypeRows = {
  [Table in keyof TypeRows["beside"]]: readonly (OfType &
    TypeRows["beside"][Table][number])[];
};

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

type PolicyTypeTable =
  | "policyTypes"
  | "policyTypeProtectors"
  | "policyTypeTiers"
  | "policyTypeSchedulingRules"
  | "policyTypeCases"
  | "policyTypeSteps";

interface PolicyTypeFilter {
  policy: string | SelectQueryBuilder<DB, "policies", { id: string }>;
  typeId?: string | undefined;
}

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

const entryOf = (columns: PolicyTypeRow, beside: PolicyTypeRows): PolicyEntry =>
  entryOfRows({ columns, beside });

export const policyColumns = [
  "id",
  "version",
  "country",
  "region",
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
  region: string | null;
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

export const fullTimeWeekOf = ({
  fullTimeWeekDays,
  fullTimeWeekMinutes,
}: Pick<PolicyRow, "fullTimeWeekDays" | "fullTimeWeekMinutes">) =>
  fullTimeWeekDays === null || fullTimeWeekMinutes === null
    ? null
    : { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes };

export const templateOf = ({
  templateCode: code,
  templateVersion: version,
}: Pick<
  PolicyRow,
  "templateCode" | "templateVersion"
>): TemplateOrigin | null =>
  code === null || version === null ? null : { code, version };

export function holidaysOf({
  holidays,
  holidaysTypeId,
}: Pick<PolicyRow, "holidays" | "holidaysTypeId">): Holidays | null {
  if (holidays === null) return null;
  return holidays === "floating"
    ? { kind: "floating", typeId: holidaysTypeId! }
    : { kind: "fixed" };
}

export function timesheetOf({
  timesheet,
  timesheetFrom,
}: Pick<PolicyRow, "timesheet" | "timesheetFrom">): Timesheet | null {
  if (timesheet === null) return null;
  return timesheet === "required"
    ? { state: "required", from: timesheetFrom! }
    : { state: timesheet };
}

const policyOf = (
  row: PolicyRow,
  types: readonly PolicyTypeRow[],
  beside: PolicyTypeRows,
): Policy => ({
  id: row.id,
  version: row.version,
  country: row.country as Country | null,
  region: row.region,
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

export async function readPoliciesInUse(
  db: Kysely<DB>,
  country?: Country,
): Promise<Policy[]> {
  const inUse = db
    .selectFrom("policies")
    .where("removed", "=", false)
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
