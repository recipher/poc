import { SYSTEM } from "@poc/db";
import { addChange } from "@poc/history";
import type { Kysely } from "kysely";

import { createMilestoneSetsData } from "../app/data/milestone-sets.server.ts";
import { milestoneSetChangeValue } from "../app/data/pay-group-milestone-sets.server.ts";
import {
  payDateStructureColumnsOf,
  payGroupChangeFields,
  payGroupColumns,
  payGroupOf,
} from "../app/data/pay-groups.server.ts";
import { approveSchedules } from "../app/data/schedule-approval.server.ts";
import { generateSchedules } from "../app/data/schedule-generation.server.ts";
import { listSchedulesIn } from "../app/data/schedule-records.server.ts";
import type { PayDateRule } from "../app/lib/pay-groups.ts";
import {
  schedulablePayPeriods,
  todayInUtc,
  type PayPeriod,
} from "../app/lib/schedules/pay-periods.ts";
import { regularCycleOf } from "../app/lib/schedules/schedule-keys.ts";
import { seededMilestoneSet } from "./seeded-milestone-sets.ts";
import type { DB } from "./types.ts";

/** Recipher Ltd's Monthly salaried. */
const recipherMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
/** Acme Construction Ireland Ltd's Weekly. */
const irelandWeekly = "01KJ4M8Z2B3W5Q6R7T8V9PG007";
/** Brightside Homes, Inc.'s Semi-monthly. */
const brightsideSemiMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG008";
/** Granite & Co Pty Ltd's Fortnightly. */
const graniteFortnightly = "01KJ4M8Z2B3W5Q6R7T8V9PG012";
/** Harbour Property Group Portugal, Lda.'s Four-weekly. */
const portugalFourWeekly = "01KJ4M8Z2B3W5Q6R7T8V9PG014";
/** Harbour Property Group Portugal, Lda.'s Monthly. */
const portugalMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG015";

/**
 * Gives six of the seeded Pay groups Schedules, between them every state
 * a Schedule has but Out of date, through the App's own generate and
 * approve, by System, each Generation from the Pay period containing today
 * (UTC), as Generations must start:
 *
 * - Recipher Ltd's Monthly salaried: Live to the end of next year, then,
 *   its Pay date rule changed, its first three periods generated again
 *   and approved, Superseding their version 1 with a version 2.
 * - Acme Construction Ireland Ltd's Weekly: Drafts for next year's weeks.
 * - Brightside Homes, Inc.'s Semi-monthly: its first six periods Live and
 *   the rest Drafts, its Pay date rule changed and the sixth generated
 *   again, so one Draft replaces a Live Schedule.
 * - Granite & Co Pty Ltd's Fortnightly: Live to the end of next year,
 *   following `seededMilestoneSet`, whose Milestones but the Pay date are
 *   the Operations team's, so they land on the UK Payroll Team's Working
 *   days in GB as well as the Legal Entity's in AU.
 * - Harbour Property Group Portugal, Lda.'s Four-weekly: Live, as far as
 *   it can be: in Portugal, it skips the periods next year's missing PT
 *   Country-year touches (`seedHolidays`), in December all of them.
 * - Harbour Property Group Portugal, Lda.'s Monthly: one Generation over
 *   this year and next, skipping the periods that touch PT next year, and
 *   leaving those it made Drafts.
 *
 * The other nine Pay groups get none. A Pay group that has had any
 * Generation, or is gone or Archived, is left exactly as it is, so a
 * reseed never piles up versions.
 */
export async function seedSchedules(db: Kysely<DB>) {
  await seeding(db, recipherMonthly, async (periods) => {
    await generate(db, recipherMonthly, periods);
    await approveDrafts(db, recipherMonthly);
    await changeRule(db, recipherMonthly, {
      kind: "day-of-month",
      day: 25,
      month: "period-month",
    });
    await generate(db, recipherMonthly, periods.slice(0, 3));
    await approveDrafts(db, recipherMonthly);
  });

  await seeding(db, irelandWeekly, async (periods) => {
    const nextYear = `${new Date().getUTCFullYear() + 1}-01-01`;
    await generate(
      db,
      irelandWeekly,
      periods.filter(({ first }) => first >= nextYear),
    );
  });

  await seeding(db, brightsideSemiMonthly, async (periods) => {
    await generate(db, brightsideSemiMonthly, periods);
    await approveDrafts(
      db,
      brightsideSemiMonthly,
      periods.slice(0, 6).map(({ first }) => first),
    );
    await changeRule(db, brightsideSemiMonthly, {
      kind: "days-before-end",
      days: 1,
    });
    await generate(db, brightsideSemiMonthly, periods.slice(5));
  });

  await seeding(db, graniteFortnightly, async (periods) => {
    await followSeededMilestoneSet(db, graniteFortnightly);
    await generate(db, graniteFortnightly, periods);
    await approveDrafts(db, graniteFortnightly);
  });

  await seeding(db, portugalFourWeekly, async (periods) => {
    await generate(db, portugalFourWeekly, periods);
    await approveDrafts(db, portugalFourWeekly);
  });

  await seeding(db, portugalMonthly, async (periods) => {
    await generate(db, portugalMonthly, periods);
  });
}

/**
 * Runs `seed` on the Pay group `payGroupId`'s schedulable Pay periods from
 * today, unless it's gone, it or its Legal Entity is Archived, or it has
 * had a Generation.
 */
async function seeding(
  db: Kysely<DB>,
  payGroupId: string,
  seed: (periods: PayPeriod[]) => Promise<void>,
) {
  const payGroup = await db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .select([
      "payGroups.frequency",
      "payGroups.periodStart",
      "payGroups.archived",
      "legalEntities.archived as legalEntityArchived",
    ])
    .where("payGroups.id", "=", payGroupId)
    .executeTakeFirst();
  if (!payGroup || payGroup.archived || payGroup.legalEntityArchived) return;
  const generated = await db
    .selectFrom("generations")
    .select("id")
    .where("payGroupId", "=", payGroupId)
    .executeTakeFirst();
  if (generated) return;
  await seed(schedulablePayPeriods(payGroup, todayInUtc()));
}

/** Generates the Pay group's Schedules for `periods`, by System. */
async function generate(
  db: Kysely<DB>,
  payGroupId: string,
  periods: PayPeriod[],
) {
  if (periods.length === 0) return;
  const generated = await generateSchedules(
    db,
    SYSTEM,
    regularCycleOf(payGroupId),
    {
      from: periods[0]!.first,
      to: periods.at(-1)!.first,
    },
  );
  if (!generated.ok) {
    throw new Error(`Couldn't seed ${payGroupId}'s: ${generated.failure}`);
  }
}

/**
 * Approves the Pay group's Drafts, by System: those of the periods whose
 * first days are `firsts`, or all.
 */
async function approveDrafts(
  db: Kysely<DB>,
  payGroupId: string,
  firsts?: string[],
) {
  const drafts = (
    await listSchedulesIn(db, regularCycleOf(payGroupId))
  ).flatMap(({ first, draft }) =>
    draft && (!firsts || firsts.includes(first)) ? [draft.id] : [],
  );
  if (drafts.length === 0) return;
  const approved = await approveSchedules(db, SYSTEM, payGroupId, drafts);
  if (!approved.ok) {
    throw new Error(`Couldn't seed ${payGroupId}'s: ${approved.failure}`);
  }
}

/**
 * Gives the Pay group the Pay date rule `rule`, by System, with its Edited
 * Change, as an Administrator's Edit would: a new input, so its next
 * Generation drafts every period again.
 */
async function changeRule(
  db: Kysely<DB>,
  payGroupId: string,
  rule: PayDateRule,
) {
  const current = await db
    .selectFrom("payGroups")
    .select([...payGroupColumns, "version"])
    .where("id", "=", payGroupId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  const before = payGroupOf(current);
  const row = await db
    .updateTable("payGroups")
    .set({
      ...payDateStructureColumnsOf({ ...before, rule }),
      version: current.version + 1,
      updatedAt: new Date(),
      updatedBy: SYSTEM,
    })
    .where("id", "=", payGroupId)
    .returning([...payGroupColumns, "version"])
    .executeTakeFirstOrThrow();
  const milestoneSet = await milestoneSetChangeValue(
    db,
    current.milestoneSetId,
  );
  await addChange(db, {
    record: "pay-group",
    kind: "edited",
    by: SYSTEM,
    before: payGroupChangeFields({
      ...before,
      version: current.version,
      milestoneSet,
    }),
    after: payGroupChangeFields({
      ...payGroupOf(row),
      version: row.version,
      milestoneSet,
    }),
  });
}

/**
 * Has the Pay group name `seededMilestoneSet`, by System, with its Edited
 * Change, as an Administrator's Edit would: the set added first, through
 * the App, should there be none of its name.
 */
async function followSeededMilestoneSet(db: Kysely<DB>, payGroupId: string) {
  const { name, frequency, kind } = seededMilestoneSet;
  const held = await db
    .selectFrom("milestoneSets")
    .select("id")
    .where("name", "=", name)
    .where("frequency", "=", frequency)
    .where("kind", "=", kind)
    .executeTakeFirst();
  let milestoneSetId = held?.id;
  if (!milestoneSetId) {
    const added = await createMilestoneSetsData(db, SYSTEM).addMilestoneSet(
      seededMilestoneSet,
    );
    if (!added.ok) {
      throw new Error(`Couldn't seed ${name}: ${added.failure}`);
    }
    milestoneSetId = added.value.id;
  }

  const current = await db
    .selectFrom("payGroups")
    .select([...payGroupColumns, "version"])
    .where("id", "=", payGroupId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (current.milestoneSetId === milestoneSetId) return;
  const row = await db
    .updateTable("payGroups")
    .set({
      milestoneSetId,
      version: current.version + 1,
      updatedAt: new Date(),
      updatedBy: SYSTEM,
    })
    .where("id", "=", payGroupId)
    .returning([...payGroupColumns, "version"])
    .executeTakeFirstOrThrow();
  await addChange(db, {
    record: "pay-group",
    kind: "edited",
    by: SYSTEM,
    before: payGroupChangeFields({
      ...payGroupOf(current),
      version: current.version,
      milestoneSet: await milestoneSetChangeValue(db, current.milestoneSetId),
    }),
    after: payGroupChangeFields({
      ...payGroupOf(row),
      version: row.version,
      milestoneSet: await milestoneSetChangeValue(db, milestoneSetId),
    }),
  });
}
