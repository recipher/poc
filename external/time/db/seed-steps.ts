import { SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { noCarryOver, type TypeSettings } from "../app/lib/policies.ts";
import { type Steps, stepsFromRule } from "../app/lib/steps.ts";
import {
  leaveTypesNamed,
  ofNoRegion,
  type SeededPolicy,
  writeOnSeededPolicies,
} from "./seed-policies.ts";
import { seedingInOne } from "./seed-writing.ts";
import { seededAccount } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

/**
 * Steps (ADR 0105) off production, so `qa` and Isolation show a Worker's
 * next Step, one just reached and none left by Impersonating (the README's
 * table): a contract's on Evergreen Maintenance's Policy in the Dominican
 * Republic, and South Korea's amounts on its Country Policy, both on the
 * Default Policy's fixed Leave year until `seedLeaveYears` moves South
 * Korea's. Written once, under a guard of its own, only while no Policy has
 * Steps, so a stage seeded before it gets them on the deploy that adds it.
 * Its Workers have no Time off by it, and it sends nothing.
 *
 * It goes by `writeOnSeededPolicies`' rule, after the Carry-overs are made,
 * so the Leave year before the one it runs in closed without Steps.
 */
export async function seedSteps(db: Kysely<DB>, today: string): Promise<void> {
  await seedingInOne(db, noStepsYet, async (db) => {
    const policies = createPoliciesData(db, SYSTEM, announcesNothing);
    const { annual } = await leaveTypesNamed(policies, {
      annual: "Annual leave",
    });
    await writeOnSeededPolicies(
      db,
      policies,
      policiesOf(annual),
      "Steps",
      today,
    );
  });
}

/** Whether no Policy has Steps. */
async function noStepsYet(db: Kysely<DB>) {
  return !(await db
    .selectFrom("policyTypeSteps")
    .select("policyId")
    .where("policyId", "in", ofNoRegion(db))
    .limit(1)
    .executeTakeFirst());
}

/** `allowance` days a Leave year, growing by `steps`, carrying nothing over. */
const perYear = (allowance: number, steps?: Steps): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance,
    carryOver: noCarryOver,
    ...(steps && { steps }),
  },
});

/**
 * What each Policy gives, examples and not legal advice: the Dominican
 * Republic's 14 Working days, over which a contract gives 25 and 1 more a
 * year up to 30, each from the next Leave year; and South Korea's 15, with
 * 1 more every 2 years from 3, up to 25, each for the Leave year it's
 * reached in.
 */
const policiesOf = (annual: string): SeededPolicy[] => [
  {
    key: "DO",
    country: "DO",
    region: null,
    accountId: null,
    entries: [[annual, perYear(14)]],
  },
  {
    key: "DO/evergreen",
    under: "DO",
    country: "DO",
    region: null,
    accountId: seededAccount("Evergreen Maintenance"),
    entries: [
      [
        annual,
        perYear(25, {
          countFrom: "next",
          list: stepsFromRule(25, {
            more: 1,
            everyYears: 1,
            fromYears: 1,
            upTo: 30,
          }),
        }),
      ],
    ],
  },
  {
    key: "KR",
    country: "KR",
    region: null,
    accountId: null,
    entries: [
      [
        annual,
        perYear(15, {
          countFrom: "reachedIn",
          list: stepsFromRule(15, {
            more: 1,
            everyYears: 2,
            fromYears: 3,
            upTo: 25,
          }),
        }),
      ],
    ],
  },
];
