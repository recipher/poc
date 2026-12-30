import { SYSTEM, type Author } from "@poc/db";
import type { Kysely } from "kysely";

import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { createEntitlementsData } from "../app/data/entitlements.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createWorkingPatternsData } from "../app/data/working-patterns.server.ts";
import { addDays, partsOf } from "../app/lib/days.ts";
import { noCarryOver } from "../app/lib/policies.ts";
import { mondayOf } from "../app/lib/timesheet.ts";
import { ofNoRegion } from "./seed-policies.ts";
import { seededAccount } from "./seeded-accounts.ts";
import {
  dateCarryOverChanges,
  seededUser,
  seededWorker,
  seedingInOne,
  skipped,
} from "./seed-writing.ts";
import type { DB } from "./types.ts";
import { decideAsShown } from "./decide-as-shown.ts";

/**
 * Time's Working patterns and hours (ADR 0086) off production, so `qa` and Isolation show Working
 * patterns and hours without setup, written through Time's data
 * functions, each with its History and counted days, dated relative to
 * `today` (the e2e run's fixed today, Monday 15 June 2026, on which each
 * shape holds):
 *
 * - Nguyễn Thị Lan, part-time: Monday to Wednesday at 7h 30m from the
 *   calendar year's start, so her Annual leave is pro-rated to 15 days,
 *   with a week of it three weeks on that counts her 3 days.
 * - José Alvarado, a two-week cycle from four Mondays back: Monday to
 *   Friday, then Monday to Thursday, at 8h.
 * - Valentina Rodríguez, changing mid-year: Monday to Friday at 6h from
 *   the calendar year's start, then Monday to Thursday at 7h 30m from the
 *   first of next month.
 * - Time off in lieu counted in hours in the Netherlands' Policy, with an
 *   Adjustment of 7h 30m for Sanne Visser, and a 7h 30m Standard day in
 *   Acme Construction's there.
 *
 * Patterns are set by the Worker's Account's Owner, an Approver. It writes
 * only while Time holds no Working pattern, no Policy but the Default sets
 * a Standard day and none counts a Type in hours, so a stage seeded before
 * them gets them once, on the deploy that adds them. Like `seedRecords`, it
 * sends nothing, and leaves out what a stage's Copies refuse.
 */
export async function seedWorkingPatterns(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, nothingSetYet, async (db) => {
    await writePatterns(db, today);
    await writeHours(db, today);
    await dateCarryOverChanges(db, today);
  });
}

/**
 * Whether Time holds no Working pattern, no Policy but the Default sets a
 * Standard day and none counts a Type in hours.
 */
async function nothingSetYet(db: Kysely<DB>) {
  const pattern = await db
    .selectFrom("workingPatterns")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  if (pattern) return false;
  const standardDay = await db
    .selectFrom("policies")
    .select("id")
    .where("region", "is", null)
    .where("country", "is not", null)
    .where("standardDayMinutes", "is not", null)
    .limit(1)
    .executeTakeFirst();
  if (standardDay) return false;
  const hours = await db
    .selectFrom("policyTypes")
    .select("policyId")
    .where("policyId", "in", ofNoRegion(db))
    .where("unit", "=", "hours")
    .limit(1)
    .executeTakeFirst();
  return !hours;
}

/** Acme Construction's and Granite & Co's Owner, who sets their patterns. */
const priya = seededUser("Priya Shah", "priyashah@recipher.co.uk");

/** A week of `days` (Monday first), each `minutes` long, the rest 0. */
const week = (days: number, minutes: number) =>
  Array.from({ length: 7 }, (_, index) => (index < days ? minutes : 0));

async function writePatterns(db: Kysely<DB>, today: string) {
  const yearStart = `${partsOf(today).year}-01-01`;
  const set = async (
    name: string,
    approver: Author,
    pattern: { from: string; weeks: number; minutes: number[] },
  ) => {
    const worker = seededWorker(name);
    const added = await createWorkingPatternsData(
      db,
      approver,
      announcesNothing,
    ).addPattern({ workerId: worker.id, ...pattern }, today);
    if (!added.ok) skipped(`${name}'s Working pattern`, added.failure);
    return added.ok ? worker : undefined;
  };

  const lan = await set("Nguyễn Thị Lan", priya, {
    from: yearStart,
    weeks: 1,
    minutes: week(3, 450),
  });
  if (lan) await bookAWeek(db, lan, priya, today);

  await set("José Alvarado", priya, {
    from: addDays(mondayOf(today), -28),
    weeks: 2,
    minutes: [...week(5, 480), ...week(4, 480)],
  });

  const valentina = await set("Valentina Rodríguez", priya, {
    from: yearStart,
    weeks: 1,
    minutes: week(5, 360),
  });
  if (valentina) {
    await set("Valentina Rodríguez", priya, {
      from: firstOfNextMonth(today),
      weeks: 1,
      minutes: week(4, 450),
    });
  }
}

/** The first day of the month after `today`'s. */
function firstOfNextMonth(today: string) {
  const { year, month } = partsOf(today);
  return month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

/**
 * A whole week of Annual leave, Monday to Friday three weeks on, asked for
 * by the Worker today and approved by `approver`: it counts only the days
 * their pattern works.
 */
async function bookAWeek(
  db: Kysely<DB>,
  worker: { id: string; author: Author },
  approver: Author,
  today: string,
) {
  const annual = (
    await createPoliciesData(db, approver, announcesNothing).listTypes()
  ).find(({ name, archived }) => name === "Annual leave" && !archived);
  if (!annual) return skipped(`${worker.author.name}'s Annual leave`, "noType");
  const monday = addDays(mondayOf(today), 21);
  const asked = await createTimeOffData(
    db,
    worker.author,
    announcesNothing,
  ).addTimeOff(
    {
      workerId: worker.id,
      typeId: annual.id,
      firstDay: monday,
      lastDay: addDays(monday, 4),
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!asked.ok) {
    return skipped(`${worker.author.name}'s Annual leave`, asked.failure);
  }
  const decided = await decideAsShown(
    createTimeOffData(db, approver, announcesNothing),
    { id: asked.value.id, workerId: worker.id, decision: "approved" },
    today,
  );
  if (!decided.ok) {
    skipped(`a decision for ${worker.author.name}`, decided.failure);
  }
}

/**
 * Time off in lieu counted in hours in the Netherlands' Policy, nothing a
 * year, with an Adjustment of 7h 30m for Sanne Visser, and a 7h 30m
 * Standard day in Acme Construction's there, by System, standing for an
 * Administrator. Left out, with a warning, where a Policy or the Type is
 * missing.
 */
async function writeHours(db: Kysely<DB>, today: string) {
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const netherlands = await policies.policyAt({
    country: "NL",
    region: null,
    accountId: null,
  });
  const inLieu = (await policies.listTypes()).find(
    ({ name, archived }) => name === "Time off in lieu" && !archived,
  );
  if (!netherlands || !inLieu) {
    skipped("Time off in lieu in hours", "noPolicyOrType");
  } else {
    const counted = await policies.setPolicyType(
      netherlands.id,
      inLieu.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 0,
          carryOver: noCarryOver,
        },
      },
      today,
    );
    if (!counted.ok) {
      skipped("Time off in lieu in hours", counted.failure);
    } else {
      const sanne = seededWorker("Sanne Visser");
      const made = await createEntitlementsData(
        db,
        SYSTEM,
        announcesNothing,
      ).addAdjustment(
        {
          workerId: sanne.id,
          typeId: inLieu.id,
          minutes: 450,
          reason: "Covered the Saturday site handover",
          leaveYear: "this",
        },
        today,
      );
      if (!made.ok) skipped("an Adjustment for Sanne Visser", made.failure);
    }
  }

  const acme = await policies.policyAt({
    country: "NL",
    region: null,
    accountId: seededAccount("Acme Construction"),
  });
  if (!acme) {
    return skipped("Acme Construction's Standard day", "noPolicy");
  }
  const set = await policies.setStandardDay(acme.id, 450, today);
  if (!set.ok) skipped("Acme Construction's Standard day", set.failure);
}
