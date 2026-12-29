import type { Author } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";
import { type ExpressionBuilder, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { isCountrys, type LayerAddress } from "../lib/effective-policy.ts";
import type { TypeRows } from "../lib/type-settings/index.ts";
import { ulid } from "../lib/ulid.ts";
import {
  holidaysOf,
  leaveYearIn,
  policyColumns,
  type PolicyRow,
  templateOf,
  timesheetOf,
} from "./policies-in-use.server.ts";

/** The fields every Policy Change compares, beside the Types it touched. */
export const policyChangeFields = ({
  id,
  version,
  country,
  region,
  accountId,
  leaveYearMonth,
  leaveYearDay,
  leaveYearMonthsAfterStart,
  holidays,
  holidaysTypeId,
  timesheet,
  timesheetFrom,
  standardDayMinutes,
  fullTimeWeekDays,
  fullTimeWeekMinutes,
  templateCode,
  templateVersion,
  templateDealtWith,
  removed,
}: PolicyRow) => ({
  id,
  version,
  country,
  // Only for a Region's, so any other's Change reads as it did before.
  ...(region !== null && { region }),
  accountId,
  // Whole, whichever kind it is. One from before there were two kinds holds
  // a `leaveYearDay` and a `leaveYearMonth`.
  leaveYear: leaveYearIn({
    leaveYearMonth,
    leaveYearDay,
    leaveYearMonthsAfterStart,
  }),
  holidays: holidaysOf({ holidays, holidaysTypeId }),
  timesheet: timesheetOf({ timesheet, timesheetFrom }),
  standardDay: standardDayMinutes,
  // Only where it's set, so a Change that leaves it reads as it did before.
  ...(fullTimeWeekDays !== null && {
    fullTimeWeek: { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes },
  }),
  ...(templateCode !== null && {
    template: templateOf({ templateCode, templateVersion }),
  }),
  ...(templateDealtWith !== null && { templateDealtWith }),
  removed,
});

/** The columns every write stamps: when, by `author`, and a version on. */
export const updatedByOf = (author: Author) => ({
  updatedAt: sql<Date>`now()`,
  updatedBy: author,
  version: sql<number>`version + 1`,
});

/**
 * The Policy with `id`'s row, locked until `trx` ends, or none if there's
 * no such Policy in use: a removed one is written to only by adding it
 * again.
 */
export const lockedPolicy = (trx: Transaction<DB>, id: string) =>
  ulid.test(id)
    ? trx
        .selectFrom("policies")
        .select(policyColumns)
        .where("id", "=", id)
        .where("removed", "=", false)
        .forUpdate()
        .executeTakeFirst()
    : Promise.resolve(undefined);

/** Picks the Policy at a layer, for a `where`, whether or not it's removed. */
export const atLayer =
  ({ country, region, accountId }: LayerAddress) =>
  (eb: ExpressionBuilder<DB, "policies">) =>
    eb.and([
      eb("country", country === null ? "is" : "=", country as Country | null),
      eb("region", region === null ? "is" : "=", region),
      eb("accountId", accountId === null ? "is" : "=", accountId),
    ]);

/**
 * Share-locks the Default Policy until `trx` ends, so a change of it waits
 * for this write, and this for one being saved. Taken before any other
 * Policy's lock, as a Country's is before its Accounts', so no two writes
 * wait for each other.
 */
export const holdDefault = (trx: Transaction<DB>) =>
  trx
    .selectFrom("policies")
    .select("id")
    .where("country", "is", null)
    .forShare()
    .executeTakeFirstOrThrow();

/**
 * Share-locks, until `trx` ends, those of the Policies between `layer`'s
 * Country's and itself: for an Account's, first its Region's, or every Region's there
 * for one for the whole Country, as handing a Type back leaves the Account's
 * own for a Region with theirs; then for one for a Region, the Account's for
 * the whole Country. Taken with the Country's held, which adding or
 * reviving any of them takes.
 */
export async function holdBetween(
  trx: Transaction<DB>,
  { country, region, accountId }: LayerAddress,
) {
  if (country === null || accountId === null) return;
  const inCountry = trx
    .selectFrom("policies")
    .select("id")
    .where("country", "=", country as Country)
    .forShare();
  await inCountry
    .where("region", "is not", null)
    .$if(region !== null, (qb) => qb.where("region", "=", region))
    .where("accountId", "is", null)
    .orderBy("region")
    .execute();
  if (region === null) return;
  await inCountry
    .where("region", "is", null)
    .where("accountId", "=", accountId)
    .execute();
}

/**
 * Share-locks the layers above the Policy with `id` until `trx` ends, for a
 * write that counts on the unit they come to, or the Policies below do: the
 * Default (`holdDefault`), its Country's, then its Region's and its Account's
 * (`holdBetween`), always in that order. Taken before that Policy's own lock,
 * and a Type's after it, so no two writes wait for each other.
 */
async function holdAbove(trx: Transaction<DB>, id: string) {
  if (!ulid.test(id)) return;
  // None ever changes, so they're read before anything is locked.
  const policy = await trx
    .selectFrom("policies")
    .select(["country", "region", "accountId"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (policy) await holdAboveLayer(trx, policy);
}

/** `holdAbove` for the Policy at `layer`, whether or not there's one there. */
export async function holdAboveLayer(
  trx: Transaction<DB>,
  layer: LayerAddress,
) {
  const { country } = layer;
  if (country === null) return;
  await holdDefault(trx);
  if (isCountrys(layer)) return;
  await trx
    .selectFrom("policies")
    .select("id")
    .where("country", "=", country as Country)
    .where("region", "is", null)
    .where("accountId", "is", null)
    .forShare()
    .execute();
  await holdBetween(trx, layer);
}

/** `lockedPolicy`, the layers above it held first (`holdAbove`). */
export async function lockedUnderAbove(trx: Transaction<DB>, id: string) {
  await holdAbove(trx, id);
  return lockedPolicy(trx, id);
}

/**
 * Locks the Types a Policy setup sets, `typeIds`, and the one its Holidays
 * float into, `floatedInto`, until `trx` ends, each as strongly as its own
 * write does (`writeEntryIn`, `floatingRefusal`). Taken in id order, after
 * the Policies' locks and before any of those writes, so no two setups wait
 * for each other. An id no Type has is left for its write to refuse.
 */
export async function holdTypes(
  trx: Transaction<DB>,
  typeIds: readonly string[],
  floatedInto: string | undefined,
) {
  const ids = new Set(floatedInto ? [...typeIds, floatedInto] : typeIds);
  for (const id of [...ids].filter((id) => ulid.test(id)).sort()) {
    const type = trx.selectFrom("types").select("id").where("id", "=", id);
    await (
      id === floatedInto ? type.forNoKeyUpdate() : type.forShare()
    ).execute();
  }
}

/** Whether each of `ids` is a Type's, Archived or not, read in `trx`. */
export async function allTypes(trx: Transaction<DB>, ids: readonly string[]) {
  if (ids.length === 0) return true;
  if (!ids.every((id) => ulid.test(id))) return false;
  const found = await trx
    .selectFrom("types")
    .select("id")
    .where("id", "in", ids)
    .execute();
  return found.length === new Set(ids).size;
}

/**
 * Stores `rows` in `trx` as what a Policy says of a Type, `of`, in place of
 * what it said: those in tables of their own replaced whole.
 */
export async function storeEntry(
  trx: Transaction<DB>,
  of: { policyId: string; typeId: string },
  { columns, beside }: TypeRows,
) {
  const stored = { ...columns, pausedBy: [...columns.pausedBy] };
  await trx
    .insertInto("policyTypes")
    .values({ ...of, ...stored })
    .onConflict((oc) => oc.columns(["policyId", "typeId"]).doUpdateSet(stored))
    .execute();
  const tables = {
    policyTypeProtectors: beside.protectors,
    policyTypeTiers: beside.tiers,
    policyTypeSchedulingRules: beside.rules,
    policyTypeCases: beside.cases,
    policyTypeSteps: beside.steps,
  };
  for (const [name, rows] of Object.entries(tables)) {
    // Every one has a `policyId` and a `typeId`, all this asks of it, and
    // its rows are as its setting writes them.
    const table = name as "policyTypeSteps";
    await trx
      .deleteFrom(table)
      .where("policyId", "=", of.policyId)
      .where("typeId", "=", of.typeId)
      .execute();
    if (rows.length > 0) {
      await trx
        .insertInto(table)
        .values(
          (rows as TypeRows["beside"]["steps"]).map((row) => ({
            ...of,
            ...row,
          })),
        )
        .execute();
    }
  }
}
