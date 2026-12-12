// The Schedule inputs loader: everything the calculation needs for one
// Pay group over one span, read once. Generating, the Generate form's
// pre-check and recalculating Drafts all use it.
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { partyKinds } from "../lib/milestone-sets.ts";
import {
  effectivePayrollProviderId,
  type PayGroup,
} from "../lib/pay-groups.ts";
import { partsOf } from "../lib/schedules/days.ts";
import type {
  CountryYear,
  PartyPlace,
  ScheduleInput,
} from "../lib/schedules/schedule.ts";
import { ulid } from "../lib/ulid.ts";

import { createPayGroupMilestoneSetData } from "./pay-group-milestone-sets.server.ts";
import { payGroupColumns, payGroupOf } from "./pay-groups.server.ts";

/**
 * A Pay group and what its Schedules are calculated from now: `input` is
 * `undefined` only should it follow a default Milestone set there's none
 * of.
 */
export interface LoadedScheduleInputs {
  payGroup: PayGroup;
  legalEntityArchived: boolean;
  input: ScheduleInput | undefined;
}

/**
 * The Pay group with `payGroupId` and its Schedules' input for the days
 * `from` to `to` (ISO dates), read in `db`: its Pay date structure; its
 * effective Milestone set's latest version; its Legal Entity, its Account,
 * if it has one, its effective Payroll provider (ADR 0050) and its Legal
 * Entity's Operations team, if it has them, each with its Country and
 * Region; the Working weeks set; and the Country-years the
 * Copy holds of those Countries from the year before `from` to the year
 * after `to`. `undefined` for an unknown or malformed id.
 */
export async function loadScheduleInputs(
  db: Kysely<DB>,
  payGroupId: string,
  { from, to }: { from: string; to: string },
): Promise<LoadedScheduleInputs | undefined> {
  if (!ulid.test(payGroupId)) return undefined;
  const row = await db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("accountCopies", "accountCopies.id", "legalEntities.accountId")
    .leftJoin(
      "operationsTeams",
      "operationsTeams.id",
      "legalEntities.operationsTeamId",
    )
    .select(payGroupColumns.map((column) => `payGroups.${column}` as const))
    .select([
      "legalEntities.archived as legalEntityArchived",
      "legalEntities.country as legalEntityCountry",
      "legalEntities.region as legalEntityRegion",
      "legalEntities.payrollProviderId as legalEntityPayrollProviderId",
      "accountCopies.id as accountId",
      "accountCopies.country as accountCountry",
      "operationsTeams.id as operationsTeamId",
      "operationsTeams.country as operationsTeamCountry",
      "operationsTeams.region as operationsTeamRegion",
    ])
    .where("payGroups.id", "=", payGroupId)
    .executeTakeFirst();
  if (!row) return undefined;
  const {
    legalEntityArchived,
    legalEntityCountry,
    legalEntityRegion,
    legalEntityPayrollProviderId,
    accountId,
    accountCountry,
    operationsTeamId,
    operationsTeamCountry,
    operationsTeamRegion,
    ...payGroupRow
  } = row;
  const payGroup = payGroupOf(payGroupRow);
  const loaded = { payGroup, legalEntityArchived };

  const milestoneSet = await createPayGroupMilestoneSetData(
    db,
  ).findEffectiveMilestoneSet(payGroup.legalEntityId, payGroup.id);
  const version =
    milestoneSet &&
    (await db
      .selectFrom("milestoneSetVersions")
      .select("id")
      .where("milestoneSetId", "=", milestoneSet.id)
      .where("number", "=", milestoneSet.latestVersion)
      .executeTakeFirst());
  if (!version) return { ...loaded, input: undefined };
  const milestones = await db
    .selectFrom("milestones")
    .select(["name", "side", "days", "role", ...partyKinds])
    .where("versionId", "=", version.id)
    .orderBy("position")
    .execute();

  const payrollProviderId = effectivePayrollProviderId(
    payGroup,
    legalEntityPayrollProviderId,
  );
  const payrollProvider =
    payrollProviderId === null
      ? undefined
      : await db
          .selectFrom("payrollProviders")
          .select(["id", "country", "region"])
          .where("id", "=", payrollProviderId)
          .executeTakeFirst();
  const parties = {
    legalEntity: {
      id: payGroup.legalEntityId,
      country: legalEntityCountry,
      region: legalEntityRegion,
    },
    account:
      accountId === null || accountCountry === null
        ? null
        : { id: accountId, country: accountCountry as Country, region: null },
    payrollProvider: payrollProvider ?? null,
    operationsTeam:
      operationsTeamId === null || operationsTeamCountry === null
        ? null
        : {
            id: operationsTeamId,
            country: operationsTeamCountry,
            region: operationsTeamRegion,
          },
  } satisfies Record<string, PartyPlace | null>;

  const countries = [
    ...new Set(
      Object.values(parties)
        .filter((party) => party !== null)
        .map(({ country }) => country),
    ),
  ];
  const [workingWeeks, countryYears] = await Promise.all([
    db
      .selectFrom("workingWeeks")
      .select(["country", "days"])
      .where("removed", "=", false)
      .execute(),
    db
      .selectFrom("holidayCountryYears")
      .select(["country", "year", "holidays"])
      .where("country", "in", countries)
      .where("year", ">=", partsOf(from).year - 1)
      .where("year", "<=", partsOf(to).year + 1)
      .execute(),
  ]);

  return {
    ...loaded,
    input: {
      structure: payGroup,
      milestoneSetVersion: { id: version.id, milestones },
      parties,
      calendar: {
        workingWeeks,
        countryYears: countryYears as CountryYear[],
      },
    },
  };
}
