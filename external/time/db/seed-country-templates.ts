import { newId, SYSTEM } from "@poc/db";
import { type Kysely, sql, type Transaction } from "kysely";

import {
  announcesNothing,
  makeCarryOvers,
} from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { adoptable } from "../app/lib/country-templates/adopting.ts";
import { countryTemplates } from "../app/lib/country-templates/index.ts";
import type { CountryTemplate } from "../app/lib/country-templates/template.ts";
import { addDays } from "../app/lib/days.ts";
import { dateCarryOverChanges, seedingInOne, skipped } from "./seed-writing.ts";
import type { DB } from "./types.ts";

/**
 * A Policy for every Country with a template and none of its own, adopted
 * from it as an Administrator would (ADR 0120), so that each can be tried
 * by Impersonating a Worker there. It goes after the other parts, whose
 * Policies it leaves as they are.
 *
 * It has no guard but each Country's Policy, so a template added later
 * joins on the deploy that adds it. A Country whose Policy an Administrator
 * added, changed or removed has one, so is left alone. A template that's
 * refused, as one in calendar days is where a Worker has leave in Working
 * days this Leave year, is left out whole with a warning, for the next
 * deploy to try again.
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
      const yesterday = addDays(today, -1);
      await makeCarryOvers(trx, yesterday);
      for (const template of await withoutPolicy(trx)) {
        await adopt(trx, template, today);
      }
      await makeCarryOvers(trx, yesterday);
      await dateCarryOverChanges(trx, today);
    },
  );
}

/**
 * Adopts `template` in a savepoint, so that one refused part of the way
 * leaves nothing. Its rows have the savepoint's own `xmin`, which
 * `seedingInOne` doesn't look for, so its Events are deleted here.
 */
async function adopt(
  trx: Transaction<DB>,
  template: CountryTemplate,
  today: string,
) {
  const policies = createPoliciesData(trx, SYSTEM, announcesNothing);
  const types = await policies.listTypes();
  const { setup } = adoptable(template, types, newId);
  await sql`savepoint adopting`.execute(trx);
  const added = await policies.addPolicyWith(
    template.country,
    null,
    setup,
    today,
  );
  if (added.ok) {
    await trx
      .deleteFrom("outbox")
      .where(
        sql<boolean>`xmin = (select xmin from policies where id = ${added.value.id})`,
      )
      .execute();
  } else {
    await sql`rollback to savepoint adopting`.execute(trx);
    const nameOf = (part: string) =>
      [...types, ...setup.newTypes].find(({ id }) => id === part)?.name ?? part;
    skipped(
      `the ${template.country} template`,
      added.failure === "refused"
        ? `${nameOf(added.part)}, ${added.refusal.failure}`
        : added.failure,
    );
  }
  await sql`release savepoint adopting`.execute(trx);
}
