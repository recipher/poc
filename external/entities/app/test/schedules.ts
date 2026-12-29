import { newId, SYSTEM } from "@poc/db";
import type {
  AccountEvent,
  Closure,
  SnapshotHoliday,
  WorkedHoliday,
} from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { applyCountryYears } from "../data/holiday-country-years.server.ts";
import type { EntitiesData } from "../data/legal-entities.server.ts";
import { receive } from "./receive.ts";
import type { SupplementaryCycleInput } from "../data/supplementary-cycles.server.ts";
import { supplementaryCycleKeyOf } from "../lib/schedules/schedule-keys.ts";
import { payDateMilestone, type Milestone } from "../lib/milestone-sets.ts";
import { addMilestoneSet } from "./milestone-sets.ts";
import { monthlyPayGroup } from "./pay-groups.ts";
import { ukPayrollTeam } from "./operations-teams.ts";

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

export async function addOperationsTeamIn(
  data: EntitiesData,
  country: Country,
  region: string | null = null,
) {
  const added = await data.addOperationsTeam({
    name: `Team ${newId()}`,
    kind: "payroll",
    country,
    region,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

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

export async function receiveAccount(
  db: Kysely<DB>,
  {
    id,
    country,
    version,
    closures,
    workedHolidays,
  }: {
    id: string;
    country: Country;
    version: number;
    closures?: Closure[];
    workedHolidays?: WorkedHoliday[];
  },
) {
  const event: AccountEvent = {
    source: "poc.account",
    detailType: "Account changed",
    detail: {
      id: newId(),
      by: SYSTEM,
      account: {
        id,
        name: `Account ${id}`,
        ownerEmail: "owner@example.com",
        country,
        plan: "Team",
        status: "Active",
        customerSince: "2021-03-14",
        seats: 3,
        archived: false,
        version,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: SYSTEM,
        ...(closures && { closures }),
        ...(workedHolidays && { workedHolidays }),
      },
    },
  };
  await receive(db, event);
}

export async function addAccountPayGroup(
  owner: Kysely<DB>,
  data: EntitiesData,
  country: Country,
) {
  const added = await addSchedulablePayGroup(owner, data, country);
  const accountId = newId();
  await receiveAccount(owner, { id: accountId, country, version: 1 });
  const milestoneSetId = await addMilestoneSet(owner, {
    name: `Set ${newId()}`,
    frequency: "monthly",
    kind: "external",
    milestones: [
      { ...funding, account: true, payrollProvider: false },
      payDateMilestone,
    ],
  });
  await owner
    .updateTable("legalEntities")
    .set({ accountId })
    .where("id", "=", added.legalEntityId)
    .execute();
  await owner
    .updateTable("payGroups")
    .set({ milestoneSetId })
    .where("id", "=", added.payGroupId)
    .execute();
  return { ...added, milestoneSetId, accountId };
}

export async function addSupplementaryCycle(
  owner: Kysely<DB>,
  data: EntitiesData,
  { legalEntityId, payGroupId }: { legalEntityId: string; payGroupId: string },
  input: Partial<SupplementaryCycleInput> = {},
) {
  const milestoneSetId =
    input.milestoneSetId === undefined
      ? await addMilestoneSet(owner, {
          name: `Bonus set ${newId()}`,
          frequency: input.frequency ?? "quarterly",
          milestones: [funding, payDateMilestone],
        })
      : input.milestoneSetId;
  const added = await data.addSupplementaryCycle(legalEntityId, payGroupId, {
    name: `Bonus ${newId()}`,
    frequency: "quarterly",
    periodStart: "2026-01-01",
    rule: { kind: "last-day" },
    ...input,
    milestoneSetId,
  });
  if (!added.ok) throw new Error(added.failure);
  const cycleId = added.value.id;
  return {
    cycleId,
    milestoneSetId,
    cycle: supplementaryCycleKeyOf(payGroupId, cycleId),
  };
}

export async function listedDrafts(
  owner: Kysely<DB>,
  data: EntitiesData,
  legalEntityId: string,
) {
  const { legalName } = await owner
    .selectFrom("legalEntities")
    .select("legalName")
    .where("id", "=", legalEntityId)
    .executeTakeFirstOrThrow();
  const { legalEntities } = await data.searchSchedules(legalName);
  const { drafts, outOfDate } = legalEntities[0]!.payGroups[0]!;
  return { drafts, outOfDate };
}
