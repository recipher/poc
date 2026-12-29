import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { partyKinds } from "../lib/milestone-sets.ts";
import {
  effectivePayrollProviderId,
  type PayDateStructure,
  type PayGroup,
} from "../lib/pay-groups.ts";
import { partsOf } from "../lib/schedules/days.ts";
import type { CycleKey, OffCycleKey } from "../lib/schedules/schedule-keys.ts";
import type {
  Closure,
  CommonInput,
  CountryYear,
  OffCycleScheduleInput,
  PartyPlace,
  ScheduleInput,
} from "../lib/schedules/schedule.ts";
import { ulid } from "../lib/ulid.ts";

import { operationsTeamPartyOf } from "./operations-teams.server.ts";
import { createPayGroupMilestoneSetData } from "./pay-group-milestone-sets.server.ts";
import { payGroupColumns, payGroupOf } from "./pay-groups.server.ts";
import { offCyclesWithMilestoneSets } from "./off-cycle-records.server.ts";
import {
  cyclesWithMilestoneSets,
  supplementaryCycleOf,
} from "./supplementary-cycles.server.ts";
import { workingWeeksHeld } from "./working-week-copies.server.ts";

export interface CyclePattern {
  structure: PayDateStructure;
  milestoneSetId: string | null;
  archived: boolean;
}

export async function cyclePatternOf(
  db: Kysely<DB>,
  cycle: CycleKey,
): Promise<CyclePattern | undefined> {
  if (!ulid.test(cycle.payGroupId)) return undefined;
  if (cycle.kind === "supplementary") {
    if (!ulid.test(cycle.supplementaryCycleId)) return undefined;
    const row = await cyclesWithMilestoneSets(db)
      .where("supplementaryCycles.id", "=", cycle.supplementaryCycleId)
      .where("supplementaryCycles.payGroupId", "=", cycle.payGroupId)
      .executeTakeFirst();
    if (!row) return undefined;
    const { frequency, periodStart, rule, archived } =
      supplementaryCycleOf(row);
    return {
      structure: { frequency, periodStart, rule },
      milestoneSetId: row.effectiveId,
      archived,
    };
  }
  const row = await db
    .selectFrom("payGroups")
    .select(payGroupColumns)
    .where("id", "=", cycle.payGroupId)
    .executeTakeFirst();
  if (!row) return undefined;
  const { frequency, periodStart, rule, legalEntityId, id } = payGroupOf(row);
  const milestoneSet = await createPayGroupMilestoneSetData(
    db,
  ).findEffectiveMilestoneSet(legalEntityId, id);
  return {
    structure: { frequency, periodStart, rule },
    milestoneSetId: milestoneSet?.id ?? null,
    archived: false,
  };
}

export interface OffCyclePattern {
  name: string;
  payDate: string;
  milestoneSetId: string | null;
  archived: boolean;
}

export async function offCyclePatternOf(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
): Promise<OffCyclePattern | undefined> {
  if (!ulid.test(offCycle.payGroupId) || !ulid.test(offCycle.offCycleId)) {
    return undefined;
  }
  const row = await offCyclesWithMilestoneSets(db)
    .where("offCycles.id", "=", offCycle.offCycleId)
    .where("offCycles.payGroupId", "=", offCycle.payGroupId)
    .executeTakeFirst();
  return (
    row && {
      name: row.name,
      payDate: row.payDate,
      milestoneSetId: row.effectiveId,
      archived: row.archived,
    }
  );
}

export interface LoadedScheduleInputs<Input = ScheduleInput> {
  payGroup: PayGroup;
  legalEntityArchived: boolean;
  input: Input | undefined;
}

export async function partyDaysOf(
  db: Kysely<DB>,
  {
    legalEntityId,
    payrollProviderId,
    from,
    to,
  }: {
    legalEntityId: string;
    payrollProviderId: string | undefined;
    from: string;
    to: string;
  },
) {
  const ofTheParties = (table: "closures" | "workedHolidays") =>
    db
      .selectFrom(table)
      .select(["legalEntityId", "date"])
      .where((eb) =>
        eb.or([
          eb("legalEntityId", "=", legalEntityId),
          ...(payrollProviderId
            ? [eb("payrollProviderId", "=", payrollProviderId)]
            : []),
        ]),
      )
      .where("date", ">=", from)
      .where("date", "<=", to)
      .orderBy("date");
  const [closureRows, workedRows] = await Promise.all([
    ofTheParties("closures").select("name").execute(),
    ofTheParties("workedHolidays").execute(),
  ]);
  const days = {
    legalEntity: { closures: [] as Closure[], workedHolidays: [] as string[] },
    payrollProvider: {
      closures: [] as Closure[],
      workedHolidays: [] as string[],
    },
  };
  const partyOf = (rowLegalEntityId: string | null) =>
    days[rowLegalEntityId === null ? "payrollProvider" : "legalEntity"];
  for (const { legalEntityId: rowLegalEntityId, date, name } of closureRows) {
    partyOf(rowLegalEntityId).closures.push({ date, name });
  }
  for (const { legalEntityId: rowLegalEntityId, date } of workedRows) {
    partyOf(rowLegalEntityId).workedHolidays.push(date);
  }
  return days;
}

export async function loadScheduleInputs(
  db: Kysely<DB>,
  cycle: CycleKey,
  span: { from: string; to: string },
): Promise<LoadedScheduleInputs | undefined> {
  if (!ulid.test(cycle.payGroupId)) return undefined;
  const pattern = await cyclePatternOf(db, cycle);
  if (!pattern) return undefined;
  const loaded = await loadInputsOf(
    db,
    cycle.payGroupId,
    pattern.milestoneSetId,
    span,
  );
  return (
    loaded && {
      ...loaded,
      input: loaded.input && { structure: pattern.structure, ...loaded.input },
    }
  );
}

export async function loadOffCycleScheduleInputs(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
): Promise<LoadedScheduleInputs<OffCycleScheduleInput> | undefined> {
  const pattern = await offCyclePatternOf(db, offCycle);
  if (!pattern) return undefined;
  return loadPickedInputs(db, offCycle.payGroupId, pattern);
}

export async function loadPickedInputs(
  db: Kysely<DB>,
  payGroupId: string,
  {
    payDate,
    milestoneSetId,
    from = payDate,
    to = payDate,
  }: {
    payDate: string;
    milestoneSetId: string | null;
    from?: string;
    to?: string;
  },
): Promise<LoadedScheduleInputs<OffCycleScheduleInput> | undefined> {
  if (!ulid.test(payGroupId)) return undefined;
  const loaded = await loadInputsOf(db, payGroupId, milestoneSetId, {
    from,
    to,
  });
  return (
    loaded && {
      ...loaded,
      input: loaded.input && { payDate, ...loaded.input },
    }
  );
}

async function loadInputsOf(
  db: Kysely<DB>,
  payGroupId: string,
  milestoneSetId: string | null,
  { from, to }: { from: string; to: string },
): Promise<LoadedScheduleInputs<CommonInput> | undefined> {
  const row = await db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("accountCopies", "accountCopies.id", "legalEntities.accountId")
    .select(payGroupColumns.map((column) => `payGroups.${column}` as const))
    .select([
      "legalEntities.archived as legalEntityArchived",
      "legalEntities.country as legalEntityCountry",
      "legalEntities.region as legalEntityRegion",
      "legalEntities.payrollProviderId as legalEntityPayrollProviderId",
      "accountCopies.id as accountId",
      "accountCopies.country as accountCountry",
      "accountCopies.closures as accountClosures",
      "accountCopies.workedHolidays as accountWorkedHolidays",
      "legalEntities.operationsTeamId",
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
    accountClosures,
    accountWorkedHolidays,
    operationsTeamId,
    ...payGroupRow
  } = row;
  const payGroup = payGroupOf(payGroupRow);
  const loaded = { payGroup, legalEntityArchived };

  const version =
    milestoneSetId === null
      ? undefined
      : await db
          .selectFrom("milestoneSetVersions")
          .select("id")
          .where("milestoneSetId", "=", milestoneSetId)
          .orderBy("number", "desc")
          .limit(1)
          .executeTakeFirst();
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
  const operationsTeam = await operationsTeamPartyOf(db, operationsTeamId);
  const places = {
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
    operationsTeam: operationsTeam
      ? {
          id: operationsTeam.id,
          country: operationsTeam.country,
          region: operationsTeam.region,
        }
      : null,
  } satisfies Record<string, PartyPlace | null>;

  const span = {
    from: `${partsOf(from).year - 1}-01-01`,
    to: `${partsOf(to).year + 1}-12-31`,
  };
  const days = await partyDaysOf(db, {
    legalEntityId: payGroup.legalEntityId,
    payrollProviderId: payrollProvider?.id,
    ...span,
  });
  const inSpan = (date: string) => date >= span.from && date <= span.to;
  const parties = {
    ...places,
    legalEntity: { ...places.legalEntity, ...days.legalEntity },
    account: places.account && {
      ...places.account,
      closures: (accountClosures ?? []).filter(({ date }) => inSpan(date)),
      workedHolidays: (accountWorkedHolidays ?? []).filter(inSpan),
    },
    payrollProvider: payrollProvider
      ? { ...payrollProvider, ...days.payrollProvider }
      : null,
  } satisfies Record<string, PartyPlace | null>;

  const countries = [
    ...new Set(
      Object.values(parties)
        .filter((party) => party !== null)
        .map(({ country }) => country),
    ),
  ];
  const [workingWeeks, countryYears] = await Promise.all([
    workingWeeksHeld(db, countries),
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
      milestoneSetVersion: { id: version.id, milestones },
      parties,
      calendar: {
        workingWeeks,
        countryYears: countryYears as CountryYear[],
      },
    },
  };
}
