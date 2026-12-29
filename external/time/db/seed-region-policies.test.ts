// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { type Kysely, sql } from "kysely";
import { describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { noCarryOver, type Counting } from "../app/lib/policies.ts";
import { localSeedOn } from "./seed.ts";
import { seededOn } from "./seeded-on.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// Each part of the seed after Time's records goes once, by a guard that looks
// for a Policy like those it writes. One for a Region is no such Policy.
// Parental leave's, which goes with the records, is in its guard's own test.

const today = "2026-06-15";
const { owner } = await seededOn(today);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

/** What a guard looks for: a Type counted each way, in hours or by Steps. */
const countings: Counting[] = [
  {
    per: "leaveYear",
    unit: "hours",
    allowance: 4800,
    carryOver: noCarryOver,
    steps: { countFrom: "next", list: [{ months: 12, allowance: 5400 }] },
  },
  {
    per: "rolling",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
  },
  {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
  },
  {
    per: "arrival",
    unit: "weeks",
    allowance: 16,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 4, closes: { count: 12, unit: "months" } },
    mostBlocks: null,
  },
];

/** Stores a Policy for a Region that sets everything the guards look for. */
async function regionPolicy() {
  const added = await policies.addPolicy({
    country: "ZW",
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  const types = await policies.listTypes();
  for (const [index, counting] of countings.entries()) {
    const set = await policies.setPolicyType(
      id,
      types[index]!.id,
      {
        approval: true,
        backdating: "none",
        counting,
      },
      setUpDay,
    );
    if (!set.ok) throw new Error(JSON.stringify(set));
  }
  await policies.setStandardDay(id, 420, today);
  await policies.setLeaveYear(id, { from: "startDate", months: 6 });
  await policies.setTimesheet(id, { state: "required", from: "2026-01-05" });
  await sql`update policies set region = 'ZW-BU' where id = ${id}`.execute(
    owner,
  );
}

/** Each Policy for no Region, and how much of the rest the seed made, on `db`. */
async function written(db: Kysely<DB>) {
  const { rows: made } = await sql`
    select country, account_id, version, standard_day_minutes, timesheet,
      leave_year_months_after_start,
      (select count(*)::int from policy_types where policy_id = policies.id) as types,
      (select count(*)::int from policy_type_steps where policy_id = policies.id) as steps
    from policies where region is null order by country, account_id
  `.execute(db);
  const { rows: rest } = await sql`
    select
      (select count(*)::int from time_off) as time_off,
      (select count(*)::int from arrivals) as arrivals,
      (select count(*)::int from occasions) as occasions,
      (select count(*)::int from working_patterns) as working_patterns,
      (select count(*)::int from timesheet_days) as timesheet_days,
      (select count(*)::int from rolling_adjustments) as rolling_adjustments,
      (select count(*)::int from carry_overs) as carry_overs
  `.execute(db);
  return { made, rest };
}

describe("Time's seed, beside a Policy for a Region", () => {
  it(
    "writes every part it would without one",
    { timeout: 60_000 },
    async () => {
      const trx = await owner.startTransaction().execute();
      await localSeedOn(today)(trx);
      const without = await written(trx);
      await trx.rollback().execute();
      expect(without).not.toEqual(await written(owner));

      await regionPolicy();
      await localSeedOn(today)(owner);

      expect(await written(owner)).toEqual(without);
    },
  );
});
