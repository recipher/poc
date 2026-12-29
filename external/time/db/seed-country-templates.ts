import { newId, SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import {
  announcesNothing,
  makeCarryOvers,
} from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { adoptable } from "../app/lib/country-templates/adopting.ts";
import { countryTemplates } from "../app/lib/country-templates/index.ts";
import type { CountryTemplate } from "../app/lib/country-templates/template.ts";
import { addDays } from "../app/lib/days.ts";
import { dateCarryOverChanges, seedingInOne, valueOf } from "./seed-writing.ts";
import type { DB } from "./types.ts";

/**
 * A Policy for every Country with a template and none of its own, adopted
 * from it as an Administrator would (ADR 0120), so that each can be tried
 * by Impersonating a Worker there. It goes after the other parts, whose
 * Policies it leaves as they are.
 *
 * It has no guard but each Country's Policy, so a template added later
 * joins on the deploy that adds it. A Country whose Policy an Administrator
 * added, changed or removed has one, so is left alone.
 *
 * One may move its Workers' Leave year, so the job's Carry-overs are made
 * either side, as of yesterday, as `seedLeaveYears` does.
 */
export async function seedCountryTemplates(
  db: Kysely<DB>,
  today: string,
  templates: readonly CountryTemplate[] = countryTemplates,
): Promise<void> {
  const withoutPolicy = async (db: Kysely<DB>) => {
    const had = await db
      .selectFrom("policies")
      .select("country")
      .where("accountId", "is", null)
      .where("region", "is", null)
      .execute();
    const countries = new Set(had.map(({ country }) => country));
    return templates.filter(({ country }) => !countries.has(country));
  };
  await seedingInOne(
    db,
    async (trx) => (await withoutPolicy(trx)).length > 0,
    async (trx) => {
      const policies = createPoliciesData(trx, SYSTEM, announcesNothing);
      const yesterday = addDays(today, -1);
      await makeCarryOvers(trx, yesterday);
      for (const template of await withoutPolicy(trx)) {
        // Read for each, as one may add Types the next uses.
        const { setup } = adoptable(
          template,
          await policies.listTypes(),
          newId,
        );
        valueOf(
          await policies.addPolicyWith(
            { country: template.country, region: null, accountId: null },
            setup,
            today,
          ),
          `adopt the ${template.country} template`,
        );
      }
      await makeCarryOvers(trx, yesterday);
      await dateCarryOverChanges(trx, today);
    },
  );
}
