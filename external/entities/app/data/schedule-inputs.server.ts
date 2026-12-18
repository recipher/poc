// The Schedule inputs loader: everything the calculation needs for one
// Cycle over one span, or for one Off-cycle, read once. Generating, the
// Generate form's pre-check and recalculating Drafts all use it.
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
import type {
  CycleKey,
  OffCycleKey,
} from "../lib/schedules/schedule-keys.ts";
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

/**
 * A Cycle's own pattern: its Pay frequency, Period start and Pay date
 * rule, the id of the Milestone set it uses now (its own, else its
 * frequency and kind's default), `null` should there be none, and whether
 * it's an Archived Supplementary cycle.
 */
export interface CyclePattern {
  structure: PayDateStructure;
  milestoneSetId: string | null;
  archived: boolean;
}

/**
 * The Cycle `cycle`'s pattern, read in `db`: the Pay group's own for its
 * Regular cycle, a Supplementary cycle's own for one. `undefined` for an
 * unknown Pay group or cycle, or a cycle of another Pay group.
 */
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

/**
 * An Off-cycle's own: its name, its picked Pay date, the id of the
 * Milestone set it uses now (its own, else the Off-cycle pool's default of
 * its Pay group's kind), `null` should there be none, and whether it's
 * Archived.
 */
export interface OffCyclePattern {
  name: string;
  payDate: string;
  milestoneSetId: string | null;
  archived: boolean;
}

/**
 * The Off-cycle `offCycle`'s own, read in `db`: `undefined` for an unknown
 * Pay group or Off-cycle, or one of another Pay group.
 */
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

/**
 * A Cycle's Pay group and what the Cycle's Schedules are calculated from
 * now: `input` is
 * `undefined` only should it follow a default Milestone set there's none
 * of.
 */
export interface LoadedScheduleInputs<Input = ScheduleInput> {
  payGroup: PayGroup;
  legalEntityArchived: boolean;
  input: Input | undefined;
}

/**
 * The Closures and Worked Holidays of the Legal Entity `legalEntityId` and
 * the Payroll provider `payrollProviderId`, if given, from `from` to `to`,
 * each by date: what the Schedule calculation and the calendars read of
 * the Parties' own days (ADR 0063). An Account's are its Copy's, not here.
 */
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
  // A row names its Legal Entity, or else it's the Payroll provider's.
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

/**
 * The Cycle `cycle`'s Pay group and the Cycle's Schedules' input for the
 * days `from` to `to` (ISO dates), read in `db`: the Cycle's own pattern
 * (`cyclePatternOf`), its Pay date structure, with what `loadInputsOf`
 * reads for its effective Milestone set's latest version. `undefined` for
 * an unknown or malformed id.
 */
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

/**
 * The Off-cycle `offCycle`'s Pay group and its Schedule's input, as
 * `loadScheduleInputs` reads a Cycle's, for the days around its picked
 * Pay date. `undefined` for an unknown or malformed id.
 */
export async function loadOffCycleScheduleInputs(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
): Promise<LoadedScheduleInputs<OffCycleScheduleInput> | undefined> {
  const pattern = await offCyclePatternOf(db, offCycle);
  if (!pattern) return undefined;
  return loadPickedInputs(db, offCycle.payGroupId, pattern);
}

/**
 * The Pay group `payGroupId`'s Off-cycle Schedule input for the picked
 * `payDate` and the Milestone set `milestoneSetId`, as
 * `loadOffCycleScheduleInputs` reads one, for the days `from` to `to`
 * around it. `undefined` for an unknown or malformed id.
 */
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

/**
 * The Pay group `payGroupId` and what its Schedules built against the
 * Milestone set `milestoneSetId`'s latest version are calculated from, for
 * the days `from` to `to` (ISO dates), read in `db`: its Parties, for
 * every Cycle and Off-cycle: its Legal Entity, its Account, if it has one,
 * its effective Payroll provider (ADR 0050) and its Legal Entity's
 * Operations team, if it has them, each with its Country and Region; the
 * Working weeks set; and, from the year before `from` to the year after
 * `to`, the Legal Entity's, Account's (from the Copy of Accounts) and
 * Payroll provider's Closures and Worked Holidays (ADR 0063) and the
 * Country-years the Copy holds of those Countries. No `input` for no set.
 */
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
      milestoneSetVersion: { id: version.id, milestones },
      parties,
      calendar: {
        workingWeeks,
        countryYears: countryYears as CountryYear[],
      },
    },
  };
}
