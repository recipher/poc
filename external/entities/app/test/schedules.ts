import { newId, SYSTEM } from "@poc/db";
import type { SnapshotHoliday } from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { applyCountryYears } from "../data/holiday-country-years.server.ts";
import type { EntitiesData } from "../data/legal-entities.server.ts";
import { payDateMilestone, type Milestone } from "../lib/milestone-sets.ts";
import { addMilestoneSet } from "./milestone-sets.ts";
import { monthlyPayGroup } from "./pay-groups.ts";
import { ukPayrollTeam } from "./operations-teams.ts";

/**
 * Funding, 2 days before the Pay date, kept by the Payroll provider: with
 * the Pay date, the Milestones of the sets `addSchedulablePayGroup` adds.
 */
export const funding: Milestone = {
  name: "Funding",
  side: "before",
  days: 2,
  role: null,
  legalEntity: false,
  account: false,
  payrollProvider: true,
  operationsTeam: false,
};

/**
 * Adds, as the owner and through `data`, an Internal Legal Entity in
 * `country` whose Payroll provider is in `country` too, and whose one
 * Pay group, Monthly, paid on the last day of the period, names a new
 * Milestone set: Funding, then the Pay date. It's operated by the UK
 * Payroll Team, unless given `operationsTeamId`. Its ids. Every test file's
 * Countries are its own, so its calendars are small and invented, never
 * the seeded Copy's.
 */
export async function addSchedulablePayGroup(
  owner: Kysely<DB>,
  data: EntitiesData,
  country: Country,
  { operationsTeamId = ukPayrollTeam }: { operationsTeamId?: string } = {},
) {
  const payrollProviderId = newId();
  await owner
    .insertInto("payrollProviders")
    .values({
      id: payrollProviderId,
      name: `Payroll ${payrollProviderId}`,
      country,
      kind: "external",
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  const milestoneSetId = await addMilestoneSet(owner, {
    name: `Set ${newId()}`,
    frequency: "monthly",
    milestones: [funding, payDateMilestone],
  });
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName: `Payroll ${newId()} Ltd`,
    country,
    region: null,
    registrationNumber: null,
    payrollProviderId,
    operationsTeamId,
    firstPayGroup: { ...monthlyPayGroup, milestoneSetId },
  });
  if (!added.ok) throw new Error(added.failure);
  const [payGroup] = await data.listPayGroups(added.value.id);
  return {
    legalEntityId: added.value.id,
    payGroupId: payGroup!.id,
    milestoneSetId,
    payrollProviderId,
  };
}

/**
 * Holds `country`'s Country-years in the Copy, each `years` key's
 * Holidays, whole-Country ones by name and date, at `version` (1 by
 * default).
 */
export async function holdCountryYears(
  db: Kysely<DB>,
  country: Country,
  years: Record<number, Record<string, string>>,
  version = 1,
) {
  await applyCountryYears(
    db,
    Object.entries(years).map(([year, holidays]) => ({
      country,
      year: Number(year),
      version,
      holidays: Object.entries(holidays).map(
        ([name, date]): SnapshotHoliday => ({ name, date, regions: [] }),
      ),
    })),
  );
}

/**
 * Adds, through `data`, an Operations team in `country` and `region`, if
 * given, with a name of its own. Its id.
 */
export async function addOperationsTeamIn(
  data: EntitiesData,
  country: Country,
  region: string | null = null,
) {
  const added = await data.addOperationsTeam({
    name: `Team ${newId()}`,
    country,
    region,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/**
 * Saves, through `data`, the Milestone set `milestoneSetId` of a Pay group
 * `addSchedulablePayGroup` added with Funding kept by the Operations team,
 * alone unless the Legal Entity keeps it too.
 */
export async function fundingByOperationsTeam(
  data: EntitiesData,
  milestoneSetId: string,
  { withLegalEntity = false } = {},
) {
  const saved = await data.saveMilestoneSet(milestoneSetId, {
    name: (await data.findMilestoneSet(milestoneSetId))!.name,
    milestones: [
      {
        ...funding,
        legalEntity: withLegalEntity,
        payrollProvider: false,
        operationsTeam: true,
      },
      payDateMilestone,
    ],
  });
  if (!saved.ok) throw new Error(saved.failure);
}
