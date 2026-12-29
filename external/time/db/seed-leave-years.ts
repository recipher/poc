import { SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import {
  announcesNothing,
  makeCarryOvers,
} from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { addDays } from "../app/lib/days.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../app/lib/policies.ts";
import {
  leaveTypesNamed,
  type SeededPolicy,
  writeOnSeededPolicies,
} from "./seed-policies.ts";
import { dateCarryOverChanges, seedingInOne } from "./seed-writing.ts";
import { seededAccount } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

/**
 * Leave years by each Worker's Start date (ADR 0104) off production, so
 * `qa` and Isolation show each kind by Impersonating (the README's table):
 * Japan's scheme on Evergreen Maintenance's Policy there, Austria's on its
 * Country Policy, and South Korea's Country Policy, which `seedSteps` leaves
 * on the Default Policy's 1 January, moved to the Start date. Written once,
 * under a guard of its own, only while no Policy starts the Leave year by
 * the Start date, so a stage seeded before it gets them on the deploy that
 * adds it. It asks for no Time off, and sends nothing.
 *
 * South Korea's move is an Administrator's, and the Carry-overs either side
 * of it the job's (`makeCarryOvers`), as of yesterday: those out of the
 * Leave years closed by 1 January, already made but for a Worker whose Copy
 * has only just arrived, then those out of any cut down by the move
 * (ADR 0106) and over since.
 */
export async function seedLeaveYears(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, noneByStartDateYet, async (db) => {
    const policies = createPoliciesData(db, SYSTEM, announcesNothing);
    const { annual } = await leaveTypesNamed(policies, {
      annual: "Annual leave",
    });
    const write = (seeded: SeededPolicy[]) =>
      writeOnSeededPolicies(
        db,
        policies,
        seeded,
        "Leave years by the Start date",
        today,
      );
    const yesterday = addDays(today, -1);

    await write(newOnes(annual));
    await makeCarryOvers(db, yesterday);
    await write([southKorea]);
    await makeCarryOvers(db, yesterday);
    await dateCarryOverChanges(db, today);
  });
}

/** Whether no Policy starts the Leave year by each Worker's Start date. */
async function noneByStartDateYet(db: Kysely<DB>) {
  return !(await db
    .selectFrom("policies")
    .select("id")
    .where("region", "is", null)
    .where("leaveYearMonthsAfterStart", "is not", null)
    .limit(1)
    .executeTakeFirst());
}

/** Annual leave, counted per Leave year as `counting` says. */
const perYear = (counting: Omit<PerLeaveYear, "per">): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", ...counting },
});

/**
 * What Japan's and Austria's Policies give, examples and not legal advice.
 * Japan's years start 6 months after the Start date, when a Waiting period
 * that earns nothing ends: 10 days then, up to 20 by 6 years 6 months, kept
 * a year longer. Austria's start on the Start date: its 30 Werktage are 25
 * Working days, 30 from the Leave year after 25 years' service, kept 2 years
 * longer. Japan's Country Policy keeps its fixed Leave year, for Kenji
 * Watanabe's Carry-over.
 */
const newOnes = (annual: string): SeededPolicy[] => [
  { key: "JP", country: "JP", region: null, accountId: null, entries: [] },
  {
    key: "JP/evergreen",
    under: "JP",
    country: "JP",
    region: null,
    accountId: seededAccount("Evergreen Maintenance"),
    leaveYear: { from: "startDate", months: 6 },
    entries: [
      [
        annual,
        perYear({
          allowance: 10,
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 18, allowance: 11 },
              { months: 30, allowance: 12 },
              { months: 42, allowance: 14 },
              { months: 54, allowance: 16 },
              { months: 66, allowance: 18 },
              { months: 78, allowance: 20 },
            ],
          },
          carryOver: {
            ...noCarryOver,
            tiers: [{ cap: 20, expiryMonths: 12 }],
          },
        }),
      ],
    ],
  },
  {
    key: "AT",
    country: "AT",
    region: null,
    accountId: null,
    leaveYear: { from: "startDate", months: 0 },
    entries: [
      [
        annual,
        perYear({
          allowance: 25,
          steps: {
            countFrom: "next",
            list: [{ months: 25 * 12, allowance: 30 }],
          },
          carryOver: {
            ...noCarryOver,
            tiers: [{ cap: 30, expiryMonths: 24 }],
          },
        }),
      ],
    ],
  },
];

/** South Korea's Policy, its Steps kept, moved to each Worker's Start date. */
const southKorea: SeededPolicy = {
  key: "KR",
  country: "KR",
  region: null,
  accountId: null,
  leaveYear: { from: "startDate", months: 0 },
  entries: [],
};
