import { newId, SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import {
  announcesNothing,
  makeCarryOvers,
} from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { adoptable } from "../app/lib/country-templates/adopting.ts";
import { templateForLayer } from "../app/lib/country-templates/index.ts";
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
import { dateCarryOverChanges, seedingInOne, valueOf } from "./seed-writing.ts";
import { seededAccount } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

/**
 * Region Policies (ADR 0121) off production, so that a stage and Isolation
 * show each state by Impersonating a Worker (the README's table):
 * California's, adopted from its template as an Administrator would, one
 * Account's Policy for the whole of the United States that hides it, and
 * another's for California as well.
 *
 * It goes after the Country templates, since adding a Region Policy adds its
 * Country's where there's none, and a Country with a Policy never has its
 * template adopted. California's own Policy is its guard: it writes once,
 * while there has never been one, and only under a Country Policy, so it
 * never brings back one an Administrator removed. Like the other parts, it
 * sends nothing, and leaves a Policy anyone else wrote as it is.
 *
 * A new Worker's last closed Leave year is made either side, as of
 * yesterday, as `seedCountryTemplates` does.
 */
export async function seedRegionLeave(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, neverYet, async (db) => {
    const policies = createPoliciesData(db, SYSTEM, announcesNothing);
    const yesterday = addDays(today, -1);
    await makeCarryOvers(db, yesterday);

    const { setup } = adoptable(
      templateForLayer({ ...california, accountId: null })!,
      await policies.listTypes(),
      newId,
    );
    valueOf(
      await policies.addPolicyWith(
        {
          country: california.country,
          region: california.region,
          accountId: null,
        },
        setup,
        today,
      ),
      "adopt the US-CA template",
    );
    const { sickness } = await leaveTypesNamed(policies, {
      sickness: "Sickness",
    });
    await writeOnSeededPolicies(
      db,
      policies,
      accountPolicies(sickness),
      "Sickness beside California’s",
      today,
    );

    await makeCarryOvers(db, yesterday);
    await dateCarryOverChanges(db, today);
  });
}

const california = { country: "US", region: "US-CA" } as const;

/**
 * Whether California has never had a Policy, one removed since included,
 * while the United States has one in use.
 */
async function neverYet(db: Kysely<DB>) {
  const ever = await db
    .selectFrom("policies")
    .select("id")
    .where("region", "=", california.region)
    .where("accountId", "is", null)
    .executeTakeFirst();
  if (ever) return false;
  return !!(await createPoliciesData(db, SYSTEM, announcesNothing).policyAt({
    country: california.country,
    region: null,
    accountId: null,
  }));
}

/** Sickness, given whole each Leave year and carrying nothing over. */
const sick = (
  counting: Pick<PerLeaveYear, "unit" | "allowance">,
): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    ...counting,
    proRate: false,
    carryOver: noCarryOver,
  },
});

/**
 * Two Accounts' Policies, examples and not legal advice: each gives its
 * Workers 3 days' Sickness across the United States, less than California's
 * 40 hours, and Granite & Co gives those in California 56 hours.
 */
const accountPolicies = (sickness: string): SeededPolicy[] => [
  {
    key: "US/fairway",
    country: california.country,
    region: null,
    accountId: seededAccount("Fairway Lettings"),
    entries: [[sickness, sick({ unit: "days", allowance: 3 })]],
  },
  {
    key: "US/granite",
    country: california.country,
    region: null,
    accountId: seededAccount("Granite & Co"),
    entries: [[sickness, sick({ unit: "days", allowance: 3 })]],
  },
  {
    key: "US-CA/granite",
    under: "US/granite",
    ...california,
    accountId: seededAccount("Granite & Co"),
    entries: [[sickness, sick({ unit: "hours", allowance: 56 * 60 })]],
  },
];
