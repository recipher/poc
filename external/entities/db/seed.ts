import { SYSTEM, type Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely } from "kysely";

import {
  payGroupChangeFields,
  payGroupColumns,
  payGroupOf,
  payDateStructureColumnsOf,
} from "../app/data/pay-groups.server.ts";
import {
  payrollProviderChangeFields,
  payrollProviderColumns,
} from "../app/data/payroll-providers.server.ts";
import {
  operationsTeamChangeFields,
  operationsTeamColumns,
} from "../app/data/operations-teams.server.ts";
import { createOperationsTeamMembersData } from "../app/data/operations-team-members.server.ts";
import { defaultMilestoneSet } from "../app/data/pay-group-milestone-sets.server.ts";
import { legalEntityDaysIn } from "../app/data/legal-entities.server.ts";
import { applyCountryYears } from "../app/data/holiday-country-years.server.ts";
import { seedMilestoneSets } from "./seed-milestone-sets.ts";
import { seedSchedules } from "./seed-schedules.ts";
import { seededAccounts } from "./seeded-accounts.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import { seededPayGroups } from "./seeded-pay-groups.ts";
import {
  seededMemberDomain,
  seededOperationsTeams,
} from "./seeded-operations-teams.ts";
import { seededPayrollProviders } from "./seeded-payroll-providers.ts";
import type { DB } from "./types.ts";

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Entities' seed, which `db:seed`, `db:reset`, the test harness and the
 * migrator off production run. A reseed is a write by System: it inserts a
 * missing seeded Legal Entity, puts back one that differs from the seed or
 * is Archived, bumping its `version` and announcing it with its Closures
 * and Worked Holidays, as its own writes announce it (ADR 0082), and leaves
 * the
 * others exactly as they are. The seeded Payroll providers and Operations
 * teams come first, so a Legal Entity can use one, then the Legal Entities, then the seeded Pay
 * groups, Entities' Copy of the platform's seeded Accounts, its Copy of
 * Holidays (`seedHolidays`), the default Milestone sets' Milestones
 * (`seedMilestoneSets`), and, last, as they use all of those, some of the
 * Pay groups' Schedules (`seedSchedules`).
 */
export const seed: Seed<DB> = async (db) => {
  const held = await seedPayrollProviders(db);
  const heldTeam = await seedOperationsTeams(db);
  await reseed(db, {
    table: "legalEntities",
    rows: seededLegalEntities.map((legalEntity) => ({
      ...legalEntity,
      payrollProviderId: held(legalEntity.payrollProviderId),
      operationsTeamId: heldTeam(legalEntity.operationsTeamId),
    })),
    seededAt,
    // As the App's own writes carry its Closures and Worked Holidays in
    // its Event (ADR 0082).
    carried: legalEntityDaysIn,
  });
  await seedPayGroups(db, held);
  await seedCopy(db, "accountCopies", seededAccounts);
  await seedHolidays(db);
  await seedMilestoneSets(db);
  await seedSchedules(db);
};

/**
 * Fills Entities' Copy of Holidays from the exported fixture, at version 0,
 * as `receive` applies a snapshot, so a Country-year a real one has reached
 * (version 1 or more) is never rolled back, and the first real one on a
 * stage replaces the seed's. It always leaves out PT for next year, counted
 * from today, so a Pay group in Portugal has a period to skip, and takes
 * out the one an earlier seed held, when next year was this one, unless an
 * Event has moved it on. Holidays in the Copy are the seed's until Holidays
 * announces (ADR 0055).
 */
async function seedHolidays(db: Kysely<DB>) {
  const nextYear = new Date().getUTCFullYear() + 1;
  const left = ({ country, year }: { country: string; year: number }) =>
    !(country === "PT" && year === nextYear);
  await applyCountryYears(
    db,
    seededCountryYears
      .filter(left)
      .map((countryYear) => ({ ...countryYear, version: 0 })),
  );
  await db
    .deleteFrom("holidayCountryYears")
    .where("country", "=", "PT")
    .where("year", "=", nextYear)
    .where("version", "=", 0)
    .execute();
}

/**
 * Inserts each seeded Payroll provider that's missing, at version 1, by
 * System, with its Added Change, unless one of its name is already in its
 * Country. Payroll providers announce nothing, and one already there is
 * left exactly as it is, renamed or Archived.
 *
 * Gives the id of the Payroll provider holding each seeded one's place, for
 * the seeded records that use it: its own, if it's there, else that of the
 * one with its name in its Country, such as one an Administrator added
 * before the seed had it.
 */
async function seedPayrollProviders(
  db: Kysely<DB>,
): Promise<(seededId: string) => string> {
  const inserted = await db
    .insertInto("payrollProviders")
    .values(
      seededPayrollProviders.map((payrollProvider) => ({
        ...payrollProvider,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      })),
    )
    // On its id, or its name within its Country.
    .onConflict((oc) => oc.doNothing())
    .returning([...payrollProviderColumns, "version"])
    .execute();
  for (const row of inserted) {
    await addChange(db, {
      record: "payroll-provider",
      kind: "added",
      by: SYSTEM,
      before: null,
      after: payrollProviderChangeFields(row),
    });
  }

  const holders = await db
    .selectFrom("payrollProviders")
    .select(["id", "country", sql<string>`lower(name)`.as("lowerName")])
    .where((eb) =>
      eb.or(
        seededPayrollProviders.flatMap(({ id, name, country }) => [
          eb("id", "=", id),
          eb.and([
            eb("country", "=", country),
            eb(sql`lower(name)`, "=", name.toLowerCase()),
          ]),
        ]),
      ),
    )
    .execute();
  const heldIds = new Map(
    seededPayrollProviders.map(({ id, name, country }) => [
      id,
      (
        holders.find((holder) => holder.id === id) ??
        holders.find(
          (holder) =>
            holder.country === country &&
            holder.lowerName === name.toLowerCase(),
        )
      )?.id ?? id,
    ]),
  );
  return (seededId) => heldIds.get(seededId) ?? seededId;
}

/**
 * Inserts each seeded Operations team that's missing, at version 1, by
 * System, with its Added Change, unless one of its name is already there,
 * then adds its members through the App, by System. It announces neither: run
 * `npm run announce` for the Copies. One already there is left exactly as it is, renamed or
 * Archived, its members too.
 *
 * Gives the id of the Operations team holding each seeded one's place, for
 * the seeded Legal Entities it operates: its own, if it's there, else that
 * of the one with its name, such as one an Administrator added before the
 * seed had it.
 */
async function seedOperationsTeams(
  db: Kysely<DB>,
): Promise<(seededId: string) => string> {
  const inserted = await db
    .insertInto("operationsTeams")
    .values(
      seededOperationsTeams.map(({ id, name, kind, country, region }) => ({
        id,
        name,
        kind,
        country,
        region,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      })),
    )
    // On its id, or its name.
    .onConflict((oc) => oc.doNothing())
    .returning([...operationsTeamColumns, "version"])
    .execute();
  for (const row of inserted) {
    await addChange(db, {
      record: "operations-team",
      kind: "added",
      by: SYSTEM,
      before: null,
      after: operationsTeamChangeFields(row),
    });
  }
  const membersData = createOperationsTeamMembersData(db, SYSTEM, undefined, {
    ownDomains: [seededMemberDomain],
  });
  for (const { id } of inserted) {
    const { members = [] } = seededOperationsTeams.find(
      (seeded) => seeded.id === id,
    )!;
    for (const email of members) {
      const added = await membersData.addOperationsTeamMember(id, email);
      if (!added.ok) {
        throw new Error(`Couldn't seed ${email}: ${added.failure}`);
      }
    }
  }

  const holders = await db
    .selectFrom("operationsTeams")
    .select(["id", sql<string>`lower(name)`.as("lowerName")])
    .where((eb) =>
      eb.or(
        seededOperationsTeams.flatMap(({ id, name }) => [
          eb("id", "=", id),
          eb(sql`lower(name)`, "=", name.toLowerCase()),
        ]),
      ),
    )
    .execute();
  const heldIds = new Map(
    seededOperationsTeams.map(({ id, name }) => [
      id,
      (
        holders.find((holder) => holder.id === id) ??
        holders.find((holder) => holder.lowerName === name.toLowerCase())
      )?.id ?? id,
    ]),
  );
  return (seededId) => heldIds.get(seededId) ?? seededId;
}

/**
 * Inserts each seeded Pay group that's missing, at version 1, by System,
 * with its Added Change, unless its Legal Entity already has a Pay group of
 * its name, as the backfill gives a Legal Entity that was there before Pay
 * groups. Each follows its Legal Entity's Payroll provider, but for the
 * seeded ones that name their own, by `held`'s id. Pay groups announce
 * nothing, and one already there is left exactly as it is, but for a
 * seeded one that names its own Payroll provider and still follows its
 * Legal Entity's, as one seeded before Pay groups had one does: it gets
 * its own, by System, with its Edited Change. One an Administrator gave
 * another is left with it.
 */
async function seedPayGroups(
  db: Kysely<DB>,
  held: (seededId: string) => string,
) {
  const inserted = await db
    .insertInto("payGroups")
    .values(
      seededPayGroups.map(
        ({ id, legalEntityId, name, payrollProviderId, ...structure }) => ({
          id,
          legalEntityId,
          name,
          ...payDateStructureColumnsOf(structure),
          payrollProviderId:
            payrollProviderId === undefined ? null : held(payrollProviderId),
          createdAt: seededAt,
          createdBy: SYSTEM,
          updatedAt: seededAt,
          updatedBy: SYSTEM,
        }),
      ),
    )
    // On its id, or its name within its Legal Entity.
    .onConflict((oc) => oc.doNothing())
    .returning([...payGroupColumns, "version"])
    .execute();
  for (const row of inserted) {
    await addChange(db, {
      record: "pay-group",
      kind: "added",
      by: SYSTEM,
      before: null,
      // Each follows its Pay frequency and kind's default.
      after: payGroupChangeFields({
        ...payGroupOf(row),
        version: row.version,
        milestoneSet: defaultMilestoneSet,
      }),
    });
  }

  for (const { id, legalEntityId, payrollProviderId } of seededPayGroups) {
    if (payrollProviderId === undefined) continue;
    const following = await db
      .selectFrom("payGroups")
      .select([...payGroupColumns, "version"])
      .where("id", "=", id)
      .where("legalEntityId", "=", legalEntityId)
      .where("payrollProviderId", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!following) continue;
    const row = await db
      .updateTable("payGroups")
      .set({
        payrollProviderId: held(payrollProviderId),
        version: following.version + 1,
        updatedAt: new Date(),
        updatedBy: SYSTEM,
      })
      .where("id", "=", id)
      .returning([...payGroupColumns, "version"])
      .executeTakeFirstOrThrow();
    await addChange(db, {
      record: "pay-group",
      kind: "edited",
      by: SYSTEM,
      // Its Milestone set doesn't change, so the Change leaves it out.
      before: payGroupChangeFields({
        ...payGroupOf(following),
        version: following.version,
        milestoneSet: defaultMilestoneSet,
      }),
      after: payGroupChangeFields({
        ...payGroupOf(row),
        version: row.version,
        milestoneSet: defaultMilestoneSet,
      }),
    });
  }
}
