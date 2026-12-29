import { SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { addDays } from "../app/lib/days.ts";
import type { TypeSettings } from "../app/lib/policies.ts";
import type { TimeOffSpan } from "../app/lib/time-off.ts";
import { mondayOf } from "../app/lib/timesheet.ts";
import {
  isSeeds,
  leaveTypesNamed,
  writeOnSeededPolicies,
  writeStories,
} from "./seed-policies.ts";
import { seededUser, seedingInOne, timeOffWriting } from "./seed-writing.ts";
import { seededAccount } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

/**
 * Leave in calendar days (ADR 0119) off production, so that a stage and
 * Isolation show a Worker for each Day count by Impersonating (the README's
 * table). Ecuador's and Uruguay's Country templates already count every day,
 * and all but Holidays and Sundays, so it goes after them and adds only
 * leave there. No Country with both a template that leaves out Holidays
 * alone and a seeded Worker has seeded Holidays, so Harbour Property Group's
 * Policy in Portugal, which does, counts so instead.
 *
 * That Policy is its guard: it writes once, while there has never been one.
 * Like the other parts, it sends nothing, and leaves a Policy anyone else
 * wrote as it is, and its Worker's leave out.
 */
export async function seedCalendarDays(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, noPolicyYet, async (db) => {
    const policies = createPoliciesData(db, SYSTEM, announcesNothing);
    const { annual } = await leaveTypesNamed(policies, {
      annual: "Annual leave",
    });
    const written = await writeOnSeededPolicies(
      db,
      policies,
      [
        {
          key: "PT/harbour",
          ...harbourInPortugal,
          entries: [[annual, thirty]],
        },
      ],
      "calendar days",
      today,
    );
    for (const country of ["EC", "UY"] as const) {
      const adopted = await policies.policyAt({
        country,
        region: null,
        accountId: null,
      });
      if (adopted && (await isSeeds(db, adopted.id))) {
        written.set(country, adopted.id);
      }
    }
    await writeStories(
      calendarDaysWriting(db, annual, today),
      givenBy,
      written,
      "leave in calendar days",
    );
  });
}

const harbourInPortugal = {
  country: "PT",
  region: null,
  accountId: seededAccount("Harbour Property Group"),
} as const;

/**
 * Whether Harbour Property Group has never had a Policy for all of Portugal,
 * one removed since included. One for a Region there is another Policy.
 */
async function noPolicyYet(db: Kysely<DB>) {
  return !(await db
    .selectFrom("policies")
    .select("id")
    .where("country", "=", harbourInPortugal.country)
    .where("accountId", "=", harbourInPortugal.accountId)
    .where("region", "is", null)
    .limit(1)
    .executeTakeFirst());
}

/**
 * Harbour Property Group's in Portugal, an example and not legal advice: a
 * contract's 30 calendar days, over the law's 22 Working days, Holidays left
 * out, carried over as the law has it.
 */
const thirty: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    dayCount: { days: "exceptHolidays" },
    allowance: 30,
    carryOver: {
      tiers: [{ cap: "unlimited", expiryMonths: 6 }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
};

/** The Policy each Worker's leave is given by, by key. */
const givenBy = {
  "Andrés Paredes": "EC",
  "João Ferreira": "PT/harbour",
  "Valentina Rodríguez": "UY",
} as const;

const span = (firstDay: string, lastDay: string): TimeOffSpan => ({
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
});

/** Each Worker's leave, asked for yesterday, dated from `today`. */
function calendarDaysWriting(
  db: Kysely<DB>,
  annual: string,
  today: string,
): Record<keyof typeof givenBy, () => Promise<void>> {
  const { day, story, request } = timeOffWriting(db, { annual }, today);
  return {
    // A Friday to a Monday, approved: 4 days, the weekend's two among them.
    "Andrés Paredes": () =>
      story("Andrés Paredes", async (andres) => {
        const friday = addDays(mondayOf(day(21)), 4);
        await request(andres, span(friday, addDays(friday, 3)), day(-2), {
          approver: seededUser("Robert Fugui", "robertfugui@recipher.co.uk"),
          decision: "approved",
        });
      }),
    // The week of the next Holiday on a day he works, from the Friday
    // before, to decide: 8 days, but for the Holiday.
    "João Ferreira": () =>
      story("João Ferreira", async (joao, { holidayFrom }) => {
        const monday = mondayOf(holidayFrom(day(28)) ?? day(28));
        await request(
          joao,
          span(addDays(monday, -3), addDays(monday, 4)),
          day(-1),
        );
      }),
    // A Monday to the next, to decide: 8 days, but for the Sunday. The
    // Friday she stops working from July counts too.
    "Valentina Rodríguez": () =>
      story("Valentina Rodríguez", async (valentina) => {
        const monday = mondayOf(day(28));
        await request(valentina, span(monday, addDays(monday, 7)), day(-1));
      }),
  };
}
