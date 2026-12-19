// Why stored Schedules' dates moved, worked out again from the Copy of
// Holidays as it is now (ADR 0059): what the grid's moved-date tooltips,
// and the calendars', say.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { partyKinds, type Party } from "../lib/milestone-sets.ts";
import { partsOf } from "../lib/schedules/days.ts";
import { movesOf } from "../lib/schedules/moves.ts";
import type {
  CountryYear,
  MoveReason,
  OffCycleScheduleInputs,
  ScheduleInputs,
} from "../lib/schedules/schedule.ts";

import type { ListedSchedule } from "./schedule-records.server.ts";

/**
 * Why each of `schedules`' dates moved off its gap-alone day, by Schedule
 * id, each in its dates' order: for each Party its Milestone (in the
 * Milestone set version it was built against) keeps, with the place and
 * Working week it was built with, the Holidays the Copy holds now and
 * the days outside that Working week, the Operations team's with its
 * name now. Empty for a date that didn't move, or whose reason the Copy
 * no longer gives.
 */
export async function movesIn(
  db: Kysely<DB>,
  schedules: readonly ListedSchedule<ScheduleInputs | OffCycleScheduleInputs>[],
): Promise<Map<string, MoveReason[][]>> {
  const moved = schedules.filter(({ dates }) =>
    dates.some(({ gapAlone, landed }) => gapAlone !== landed),
  );
  if (moved.length === 0) return new Map();

  const versionIds = [
    ...new Set(moved.map(({ inputs }) => inputs.milestoneSetVersionId)),
  ];
  const countries = [
    ...new Set(
      moved.flatMap(({ inputs }) =>
        Object.values(inputs.parties).map(({ country }) => country),
      ),
    ),
  ];
  const years = [
    ...new Set(
      moved.flatMap(({ dates }) =>
        dates.map(({ gapAlone }) => partsOf(gapAlone).year),
      ),
    ),
  ];
  const teamIds = [
    ...new Set(
      moved.flatMap(({ inputs }) =>
        inputs.parties.operationsTeam ? [inputs.parties.operationsTeam.id] : [],
      ),
    ),
  ];
  const [milestones, countryYears, teams] = await Promise.all([
    db
      .selectFrom("milestones")
      .select(["versionId", ...partyKinds])
      .where("versionId", "in", versionIds)
      .orderBy("versionId")
      .orderBy("position")
      .execute(),
    countries.length === 0
      ? []
      : db
          .selectFrom("holidayCountryYears")
          .select(["country", "year", "holidays"])
          .where("country", "in", countries)
          .where("year", "in", years)
          .execute(),
    teamIds.length === 0
      ? []
      : db
          .selectFrom("operationsTeams")
          .select(["id", "name"])
          .where("id", "in", teamIds)
          .execute(),
  ]);
  const teamNames = new Map(teams.map(({ id, name }) => [id, name]));

  // Each version's Milestones, in order, by the roles each keeps.
  const keeps = new Map<string, Party[][]>();
  for (const { versionId, ...milestone } of milestones) {
    keeps.set(versionId, [
      ...(keeps.get(versionId) ?? []),
      partyKinds.filter((party) => milestone[party]),
    ]);
  }
  return new Map(
    moved.map((schedule) => [
      schedule.id,
      movesOf(
        {
          dates: schedule.dates,
          keeps: keeps.get(schedule.inputs.milestoneSetVersionId) ?? [],
          inputs: schedule.inputs,
          operationsTeamName:
            schedule.inputs.parties.operationsTeam &&
            teamNames.get(schedule.inputs.parties.operationsTeam.id),
        },
        countryYears as CountryYear[],
      ),
    ]),
  );
}
