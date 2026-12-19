import { SYSTEM } from "@poc/db";
import { addChange } from "@poc/history";
import { sql, type Kysely } from "kysely";

import { createMilestoneSetsData } from "../app/data/milestone-sets.server.ts";
import { milestoneSetChangeValue } from "../app/data/pay-group-milestone-sets.server.ts";
import {
  payDateStructureColumnsOf,
  payGroupChangeFields,
  payGroupColumns,
  payGroupOf,
} from "../app/data/pay-groups.server.ts";
import { createOffCyclesData } from "../app/data/off-cycles.server.ts";
import { approveSchedules } from "../app/data/schedule-approval.server.ts";
import { generateSchedules } from "../app/data/schedule-generation.server.ts";
import {
  listOffCycleSchedulesIn,
  listSchedulesIn,
} from "../app/data/schedule-records.server.ts";
import {
  createSupplementaryCyclesData,
  type SupplementaryCycleInput,
} from "../app/data/supplementary-cycles.server.ts";
import type { PayDateRule } from "../app/lib/pay-groups.ts";
import { addDays } from "../app/lib/schedules/days.ts";
import {
  schedulablePayPeriods,
  todayInUtc,
  type PayPeriod,
} from "../app/lib/schedules/pay-periods.ts";
import {
  offCycleKeyOf,
  regularCycleOf,
  supplementaryCycleKeyOf,
  type CycleKey,
  type OffCycleKey,
  type SupplementaryCycleKey,
} from "../app/lib/schedules/schedule-keys.ts";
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
 * The other nine Pay groups get none. A Pay group whose Regular cycle has
 * had any Generation, or is gone or Archived, has its Regular cycle left
 * exactly as it is, so a reseed never piles up versions.
 *
 * Then, through the App's Supplementary cycles and Off-cycles, by System:
 *
 * - Recipher Ltd's Monthly salaried: "Quarterly bonus", Quarterly from 1
 *   January, paid on the last day, Live to the end of next year, its
 *   dates on the Monthly's, so they clash; Off-cycles "Retention
 *   payment", 30 days from today, Live, and "Relocation allowance", 60
 *   days from today, a Draft.
 * - Brightside Homes, Inc.'s Semi-monthly: "Half-yearly commission",
 *   Drafts alone; Off-cycle "Spot bonus", 45 days from today, Live, then
 *   Archived.
 * - Granite & Co Pty Ltd's Fortnightly: "Annual bonus", from 1 July,
 *   Live; "Monthly commission", its first three periods Live, then
 *   Archived, discarding its other Drafts.
 * - Harbour Property Group Portugal, Lda.'s Monthly: Off-cycle "Summer
 *   bonus", 15 July next year, saved with no Draft as PT is missing.
 *
 * Each is guarded on its own: added only while its Pay group has no
 * Supplementary cycle or Off-cycle of its name, Archived or not, and
 * generated only while it's open and has had no Generation, so a stage
 * seeded before them gets them once. None is left Out of date.
 */
export async function seedSchedules(db: Kysely<DB>) {
  await seeding(db, recipherMonthly, async (periods) => {
    await generate(db, regularCycleOf(recipherMonthly), periods);
    await approveDrafts(db, regularCycleOf(recipherMonthly));
    await changeRule(db, recipherMonthly, {
      kind: "day-of-month",
      day: 25,
      month: "period-month",
    });
    await generate(db, regularCycleOf(recipherMonthly), periods.slice(0, 3));
    await approveDrafts(db, regularCycleOf(recipherMonthly));
  });

  await seeding(db, irelandWeekly, async (periods) => {
    const nextYear = `${new Date().getUTCFullYear() + 1}-01-01`;
    await generate(
      db,
      regularCycleOf(irelandWeekly),
      periods.filter(({ first }) => first >= nextYear),
    );
  });

  await seeding(db, brightsideSemiMonthly, async (periods) => {
    await generate(db, regularCycleOf(brightsideSemiMonthly), periods);
    await approveDrafts(
      db,
      regularCycleOf(brightsideSemiMonthly),
      periods.slice(0, 6).map(({ first }) => first),
    );
    await changeRule(db, brightsideSemiMonthly, {
      kind: "days-before-end",
      days: 1,
    });
    await generate(db, regularCycleOf(brightsideSemiMonthly), periods.slice(5));
  });

  await seeding(db, graniteFortnightly, async (periods) => {
    await followSeededMilestoneSet(db, graniteFortnightly);
    await generate(db, regularCycleOf(graniteFortnightly), periods);
    await approveDrafts(db, regularCycleOf(graniteFortnightly));
  });

  await seeding(db, portugalFourWeekly, async (periods) => {
    await generate(db, regularCycleOf(portugalFourWeekly), periods);
    await approveDrafts(db, regularCycleOf(portugalFourWeekly));
  });

  await seeding(db, portugalMonthly, async (periods) => {
    await generate(db, regularCycleOf(portugalMonthly), periods);
  });

  await seedingCycle(db, recipherMonthly, quarterlyBonus, async (cycle) => {
    await generate(db, cycle.key, cycle.periods);
    await approveDrafts(db, cycle.key);
  });

  await seedingCycle(
    db,
    brightsideSemiMonthly,
    halfYearlyCommission,
    async (cycle) => {
      await generate(db, cycle.key, cycle.periods);
    },
  );

  await seedingCycle(db, graniteFortnightly, annualBonus, async (cycle) => {
    await generate(db, cycle.key, cycle.periods);
    await approveDrafts(db, cycle.key);
  });

  await seedingCycle(
    db,
    graniteFortnightly,
    monthlyCommission,
    async (cycle) => {
      await generate(db, cycle.key, cycle.periods);
      await approveDrafts(
        db,
        cycle.key,
        cycle.periods.slice(0, 3).map(({ first }) => first),
      );
      await archiveCycle(db, cycle);
    },
  );

  const today = todayInUtc();
  await seedingOffCycle(
    db,
    recipherMonthly,
    { name: "Retention payment", payDate: addDays(today, 30) },
    approveOffCycle,
  );
  await seedingOffCycle(db, recipherMonthly, {
    name: "Relocation allowance",
    payDate: addDays(today, 60),
  });
  await seedingOffCycle(
    db,
    brightsideSemiMonthly,
    { name: "Spot bonus", payDate: addDays(today, 45) },
    async (offCycle) => {
      await approveOffCycle(offCycle);
      await archiveOffCycle(offCycle);
    },
  );
  const nextYear = Number(today.slice(0, 4)) + 1;
  await seedingOffCycle(db, portugalMonthly, {
    name: "Summer bonus",
    payDate: `${nextYear}-07-15`,
  });
}

/**
 * Recipher Ltd's Monthly salaried's "Quarterly bonus": paid on a quarter's
 * last day, which is a month's too, so its dates fall on the Monthly's.
 */
const quarterlyBonus: SupplementaryCycleInput = {
  name: "Quarterly bonus",
  frequency: "quarterly",
  periodStart: "2026-01-01",
  rule: { kind: "last-day" },
  milestoneSetId: null,
};

/**
 * Granite & Co Pty Ltd's Fortnightly's "Annual bonus", over Australia's
 * financial year, from 1 July.
 */
const annualBonus: SupplementaryCycleInput = {
  name: "Annual bonus",
  frequency: "annually",
  periodStart: "2026-07-01",
  rule: { kind: "last-day" },
  milestoneSetId: null,
};

/**
 * Granite & Co Pty Ltd's Fortnightly's "Monthly commission", paid 5 days
 * after each month ends.
 */
const monthlyCommission: SupplementaryCycleInput = {
  name: "Monthly commission",
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "days-after-end", days: 5 },
  milestoneSetId: null,
};

/** Brightside Homes, Inc.'s Semi-monthly's "Half-yearly commission". */
const halfYearlyCommission: SupplementaryCycleInput = {
  name: "Half-yearly commission",
  frequency: "half-yearly",
  periodStart: "2026-01-01",
  rule: { kind: "last-day" },
  milestoneSetId: null,
};

/**
 * The Pay group `payGroupId`, unless it's gone or it or its Legal Entity
 * is Archived.
 */
async function openPayGroup(db: Kysely<DB>, payGroupId: string) {
  const payGroup = await db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .select([
      "payGroups.legalEntityId",
      "payGroups.frequency",
      "payGroups.periodStart",
      "payGroups.archived",
      "legalEntities.archived as legalEntityArchived",
    ])
    .where("payGroups.id", "=", payGroupId)
    .executeTakeFirst();
  return payGroup && !payGroup.archived && !payGroup.legalEntityArchived
    ? payGroup
    : undefined;
}

/**
 * Runs `seed` on the Pay group `payGroupId`'s schedulable Pay periods from
 * today, unless it's gone, it or its Legal Entity is Archived, or its
 * Regular cycle has had a Generation.
 */
async function seeding(
  db: Kysely<DB>,
  payGroupId: string,
  seed: (periods: PayPeriod[]) => Promise<void>,
) {
  const payGroup = await openPayGroup(db, payGroupId);
  if (!payGroup) return;
  const generated = await db
    .selectFrom("generations")
    .select("id")
    .where("payGroupId", "=", payGroupId)
    .where("supplementaryCycleId", "is", null)
    .where("offCycleId", "is", null)
    .executeTakeFirst();
  if (generated) return;
  await seed(schedulablePayPeriods(payGroup, todayInUtc()));
}

/**
 * The Pay group `payGroupId`'s row in `table` whose name is `name`,
 * ignoring case, Archived or not.
 */
function namedIn(
  db: Kysely<DB>,
  table: "supplementaryCycles" | "offCycles",
  payGroupId: string,
  name: string,
) {
  return db
    .selectFrom(table)
    .select(["id", "archived"])
    .where("payGroupId", "=", payGroupId)
    .where(sql<string>`lower(name)`, "=", name.toLowerCase())
    .executeTakeFirst();
}

/** A seeded Supplementary cycle, and its schedulable Pay periods from today. */
interface SeededCycle {
  legalEntityId: string;
  key: SupplementaryCycleKey;
  periods: PayPeriod[];
}

/**
 * Runs `seed` on the Pay group `payGroupId`'s Supplementary cycle `input`,
 * added through the App, by System, should the Pay group have no
 * Supplementary cycle or Off-cycle of its name, Archived or not: unless
 * the Pay group's gone or it or its Legal Entity is Archived, an
 * Off-cycle has the name, or the cycle is Archived or has had a
 * Generation.
 */
async function seedingCycle(
  db: Kysely<DB>,
  payGroupId: string,
  input: SupplementaryCycleInput,
  seed: (cycle: SeededCycle) => Promise<void>,
) {
  const payGroup = await openPayGroup(db, payGroupId);
  if (!payGroup) return;
  const { legalEntityId } = payGroup;
  if (await namedIn(db, "offCycles", payGroupId, input.name)) return;
  let cycle = await namedIn(db, "supplementaryCycles", payGroupId, input.name);
  if (!cycle) {
    const added = await createSupplementaryCyclesData(
      db,
      SYSTEM,
    ).addSupplementaryCycle(legalEntityId, payGroupId, input);
    if (!added.ok) {
      throw new Error(`Couldn't seed ${input.name}: ${added.failure}`);
    }
    cycle = added.value;
  }
  if (cycle.archived) return;
  const generated = await db
    .selectFrom("generations")
    .select("id")
    .where("supplementaryCycleId", "=", cycle.id)
    .executeTakeFirst();
  if (generated) return;
  await seed({
    legalEntityId,
    key: supplementaryCycleKeyOf(payGroupId, cycle.id),
    periods: schedulablePayPeriods(input, todayInUtc()),
  });
}

/** A seeded Off-cycle, and where it's written. */
interface SeededOffCycle {
  db: Kysely<DB>;
  key: OffCycleKey;
}

/**
 * Adds the Off-cycle `input` to the Pay group `payGroupId`, following its
 * pool's default, and generates its Draft, through the App, by System,
 * then runs `seed` on it, should the Pay group have no Supplementary cycle
 * or Off-cycle of its name, Archived or not. One already there is
 * generated, and `seed` run on it, only if it's open and has had no
 * Generation. Nothing, should the Pay group be gone or it or its Legal
 * Entity Archived.
 */
async function seedingOffCycle(
  db: Kysely<DB>,
  payGroupId: string,
  input: { name: string; payDate: string },
  seed: (offCycle: SeededOffCycle) => Promise<void> = async () => {},
) {
  if (!(await openPayGroup(db, payGroupId))) return;
  if (await namedIn(db, "supplementaryCycles", payGroupId, input.name)) {
    return;
  }
  const offCycles = createOffCyclesData(db, SYSTEM);
  let offCycle = await namedIn(db, "offCycles", payGroupId, input.name);
  if (!offCycle) {
    const added = await offCycles.addOffCycle(payGroupId, {
      ...input,
      milestoneSetId: null,
    });
    if (!added.ok) {
      throw new Error(`Couldn't seed ${input.name}: ${added.failure}`);
    }
    offCycle = added.value.offCycle;
  } else {
    if (offCycle.archived) return;
    const generated = await db
      .selectFrom("generations")
      .select("id")
      .where("offCycleId", "=", offCycle.id)
      .executeTakeFirst();
    if (generated) return;
    const again = await offCycles.generateOffCycleAgain(
      payGroupId,
      offCycle.id,
    );
    if (!again.ok) {
      throw new Error(`Couldn't seed ${input.name}: ${again.failure}`);
    }
  }
  await seed({ db, key: offCycleKeyOf(payGroupId, offCycle.id) });
}

/** Approves the Off-cycle's Draft, by System, if it has one. */
async function approveOffCycle({ db, key }: SeededOffCycle) {
  const { draft } = await listOffCycleSchedulesIn(db, key);
  await approve(db, key.payGroupId, draft ? [draft.id] : []);
}

/** Archives the Off-cycle, by System, calling it off. */
async function archiveOffCycle({ db, key }: SeededOffCycle) {
  const archived = await createOffCyclesData(db, SYSTEM).archiveOffCycle(
    key.payGroupId,
    key.offCycleId,
  );
  if (!archived.ok) {
    throw new Error(`Couldn't seed ${key.payGroupId}'s: ${archived.failure}`);
  }
}

/** Generates the Cycle `cycle`'s Schedules for `periods`, by System. */
async function generate(db: Kysely<DB>, cycle: CycleKey, periods: PayPeriod[]) {
  if (periods.length === 0) return;
  const generated = await generateSchedules(db, SYSTEM, cycle, {
    from: periods[0]!.first,
    to: periods.at(-1)!.first,
  });
  if (!generated.ok) {
    throw new Error(
      `Couldn't seed ${cycle.payGroupId}'s: ${generated.failure}`,
    );
  }
}

/**
 * Approves the Cycle `cycle`'s Drafts, by System: those of the periods
 * whose first days are `firsts`, or all.
 */
async function approveDrafts(
  db: Kysely<DB>,
  cycle: CycleKey,
  firsts?: string[],
) {
  const drafts = (await listSchedulesIn(db, cycle)).flatMap(
    ({ first, draft }) =>
      draft && (!firsts || firsts.includes(first)) ? [draft.id] : [],
  );
  await approve(db, cycle.payGroupId, drafts);
}

/**
 * Archives the Supplementary cycle `cycle`, by System, discarding its
 * Drafts ("Supplementary cycle archived").
 */
async function archiveCycle(db: Kysely<DB>, cycle: SeededCycle) {
  const { payGroupId, supplementaryCycleId } = cycle.key;
  const archived = await createSupplementaryCyclesData(
    db,
    SYSTEM,
  ).archiveSupplementaryCycle(
    cycle.legalEntityId,
    payGroupId,
    supplementaryCycleId,
  );
  if (!archived.ok) {
    throw new Error(`Couldn't seed ${payGroupId}'s: ${archived.failure}`);
  }
}

/** Approves the Pay group `payGroupId`'s Drafts `drafts`, by System. */
async function approve(db: Kysely<DB>, payGroupId: string, drafts: string[]) {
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
