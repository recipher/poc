import { SYSTEM } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import { leaveYearFigures } from "../app/data/leave-year-figures.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { insertYearlyAddition } from "../app/data/yearly-additions.server.ts";
import { leaveYearAfter, leaveYearHolding } from "../app/lib/leave-year.ts";
import { leaveTypesNamed } from "./seed-policies.ts";
import { seededWorker, seedingInOne, skipped } from "./seed-writing.ts";
import type { DB } from "./types.ts";

/** Each Worker's Yearly addition to Annual leave, in Working days. */
const seeded = [
  {
    name: "Martín Pereira",
    days: 2,
    ends: false,
    reason: "Service with an earlier employer",
  },
  {
    name: "Jón Einarsson",
    days: 3,
    ends: true,
    reason: "Agreed on joining, for two Leave years",
  },
  {
    name: "Óscar Mejía",
    days: 1.5,
    ends: false,
    reason: "Extra days by law",
  },
];

/**
 * Yearly additions (ADR 0124) off production, to some Workers' Annual leave
 * from the Leave year each is in: with no end, but for Jón Einarsson's, whose
 * last is the next. Written once, only while Time holds none, so a stage
 * seeded before it gets them on the deploy that adds it.
 */
export async function seedYearlyAdditions(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, noneYet, async (db) => {
    const policies = createPoliciesData(db, SYSTEM, announcesNothing);
    const { annual } = await leaveTypesNamed(policies, {
      annual: "Annual leave",
    });
    const workers = seeded.map((addition) => ({
      ...addition,
      workerId: seededWorker(addition.name).id,
    }));
    const figures = await leaveYearFigures(
      db,
      workers.map(({ workerId }) => workerId),
      { today },
    );
    for (const { name, workerId, days, ends, reason } of workers) {
      const facts = figures.get(workerId);
      if (!facts) {
        skipped(`${name}'s Yearly addition`, "workerNotFound");
        continue;
      }
      const { leaveYears } = facts;
      const { bounds } = leaveYearHolding(leaveYears, today);
      await insertYearlyAddition(
        db,
        {
          workerId,
          typeId: annual,
          country: facts.yearlyAdditions.country as Country,
          days,
          firstYearStart: bounds.start,
          lastYearStart: ends
            ? leaveYearAfter(leaveYears, bounds).bounds.start
            : null,
          reason,
        },
        SYSTEM,
      );
    }
  });
}

async function noneYet(db: Kysely<DB>) {
  return !(await db
    .selectFrom("yearlyAdditions")
    .select("id")
    .limit(1)
    .executeTakeFirst());
}
