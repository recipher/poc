// The Requirement reminders (ADR 0074, ADR 0079): a Worker, and through
// the Inbox their Approvers, is told once per Requirement and Leave year,
// 28 days before the last day its Block could start, or what's missing of
// a total would still fit, of a Requirement not yet booked.
// `TimeCarryOverJob` sends them by `remindRequirements`, after the
// Carry-overs' own; the Inbox does the rest. A Requirement has no row of
// its own per Worker and year to mark, so the ones reminded are kept in
// `requirement_reminders`, never deleted.
import { newId, SYSTEM } from "@poc/db";
import {
  requirementNotYetBookedDetailType,
  timeSource,
  type RequirementNotYetBookedEvent,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { addMonths } from "../lib/days.ts";
import type { EffectivePolicy } from "../lib/effective-policy.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import {
  type DueRequirement,
  requirementRemindersDue,
} from "../lib/requirement-reminders.ts";
import {
  isRequirement,
  piecesOfType,
  type RuledType,
  ruledTypesOf,
  ruleLengthText,
  ruleText,
} from "../lib/scheduling.ts";
import { asksForBlock, spanJudgedOver } from "../lib/requirements.ts";
import { standingStates } from "../lib/time-off.ts";
import { shownProgressOf } from "../lib/totals.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import { eachApart } from "./carry-overs.server.ts";
import { reachOf, readTimeOffTouching } from "./standing-time-off.server.ts";
import { lockWorker, yearsTouching } from "./time-off-core.server.ts";
import type { WorkerPolicy } from "./time-off-reads.server.ts";
import {
  type WorkerWithPolicy,
  workersWithPolicies,
} from "./workers-in-use.server.ts";
import { leaveYearsBy, readClosedYears } from "./closed-years.server.ts";
import { workingCalendarInputs } from "./workers.server.ts";

/** A Worker in use with Requirements in their Effective Policy today. */
interface RequiredWorker {
  id: string;
  name: string;
  startDate: string;
  leaveYear: LeaveYear;
  types: RuledType[];
}

/** Those of a Worker's Types with Requirements, as `policy`, theirs, has them. */
const requiredTypesOf = (
  policy: Pick<EffectivePolicy, "types">,
  worker: { startDate: string; leavingDate: string | null },
) =>
  ruledTypesOf(policy.types, worker).filter(({ rules }) =>
    rules.some(isRequirement),
  );

/**
 * How many Requirements of the Worker `found` is of are due their reminder
 * on `today`, reminded of already or not: what Home counts (ADR 0107), by
 * the reminder's own rule.
 */
export async function countUnbookedRequirements(
  db: Kysely<DB>,
  { worker, policy }: Pick<WorkerPolicy, "worker" | "policy">,
  today: string,
): Promise<number> {
  const types = requiredTypesOf(policy, worker);
  if (types.length === 0) return 0;
  const due = await requirementsDue(
    db,
    {
      id: worker.id,
      startDate: worker.startDate,
      leaveYear: policy.leaveYear,
      types,
    },
    today,
  );
  return due.length;
}

/**
 * How many Requirements are due their reminder on `today` among the Workers
 * with `workerIds` in use then, reminded of already or not, by the same
 * rule: in as many queries for many Workers as for one, but for one more
 * per Country.
 */
export async function countUnbookedRequirementsAmong(
  db: Kysely<DB>,
  workerIds: readonly string[],
  today: string,
): Promise<number> {
  if (workerIds.length === 0) return 0;
  const { workers } = await workersWithPolicies(db, today, {
    among: workerIds,
  });
  const due = await requirementsDueOf(db, requiredWorkersOf(workers), today);
  return [...due.values()].reduce((sum, { length }) => sum + length, 0);
}

/** Those of `workers` with Requirements, as the reminders read them. */
const requiredWorkersOf = (
  workers: readonly WorkerWithPolicy[],
): RequiredWorker[] =>
  workers.flatMap(({ policy, ...row }) => {
    const ruled = requiredTypesOf(policy, row);
    return ruled.length === 0
      ? []
      : [
          {
            id: row.id,
            name: row.name,
            startDate: row.startDate,
            leaveYear: policy.leaveYear,
            types: ruled,
          },
        ];
  });

/**
 * Sends the reminders due on `today`: for every Worker in use, not
 * Archived and not left, each Requirement of a Type their Effective Policy
 * today counts per Leave year that applies to them in a Leave year and is
 * due its reminder (`requirementRemindersDue`: not yet booked, its last
 * start, or for a total the last day what's missing would fit, at most 28
 * days off and they're employed on it), with no row in
 * `requirement_reminders`: in one transaction per Worker, under their
 * lock (ADR 0067), a row per Requirement and Leave year, and a
 * `Requirement not yet booked` by System in the outbox. One reminded is
 * never reminded again, even booked and cancelled; one booked later gets
 * no follow-up. Resolves to how many it reminded. A Worker's failure is
 * logged and the rest carry on; then it rejects, so that the run shows,
 * and the next run reminds them.
 */
export async function remindRequirements(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const { workers } = await workersWithPolicies(db, today);
  return eachApart(
    db,
    requiredWorkersOf(workers),
    (trx, worker) => remindWorker(trx, worker, today),
    {
      failure: ({ id }) => `Couldn't remind Worker ${id} of Requirements`,
      summary: (failed, reminded) =>
        `Couldn't remind ${failed} Worker${failed === 1 ? "" : "s"} of Requirements, after ${reminded} reminders: the next run reminds them.`,
    },
  );
}

/** A Requirement due its reminder, with its Type. */
type Due = DueRequirement & { type: RuledType };

/** The Requirements of `worker` alone that `requirementsDueOf` gives. */
const requirementsDue = async (
  db: Kysely<DB>,
  worker: Omit<RequiredWorker, "name">,
  today: string,
): Promise<Due[]> =>
  (await requirementsDueOf(db, [worker], today)).get(worker.id) ?? [];

/**
 * The Requirements of each of `workers` due their reminder on `today`
 * (`requirementRemindersDue`), by Worker, each with its Type, whether one
 * was reminded already or not.
 */
async function requirementsDueOf(
  db: Kysely<DB>,
  workers: readonly Omit<RequiredWorker, "name">[],
  today: string,
): Promise<Map<string, Due[]>> {
  if (workers.length === 0) return new Map();
  const ids = workers.map(({ id }) => id);
  const closed = await readClosedYears(db, ids);
  const asked = workers.map((worker) => {
    const leaveYears = leaveYearsBy(closed, worker, worker.leaveYear);
    const { bounds: current } = leaveYearHolding(leaveYears, today);
    // The Leave year before (and the one before that, where it's cut down)
    // to the one after, and the Season of the last,
    // which may run on past its end.
    const { start: from, end } = spanJudgedOver(leaveYears, current);
    const span = { workerId: worker.id, from, to: addMonths(end, 12) };
    return { worker, leaveYears, span };
  });
  const spans = asked.map(({ span }) => span);
  const { first, last } = reachOf(spans);
  const [calendars, standing] = await Promise.all([
    workingCalendarInputs(db, ids, yearsTouching(first, last)),
    readTimeOffTouching(db, spans, standingStates),
  ]);
  return new Map(
    asked.map(({ worker, leaveYears }) => {
      const input = calendars.get(worker.id);
      if (!input) return [worker.id, []];
      const calendar = workingCalendarOf(input);
      const theirs = standing.get(worker.id) ?? [];
      return [
        worker.id,
        worker.types.flatMap((type) =>
          requirementRemindersDue({
            rules: type.rules,
            pieces: piecesOfType(theirs, type.typeId, today),
            standing: theirs,
            calendar,
            leaveYears,
            employed: type.employed,
            dayCount: type.dayCount,
            today,
          }).map((reminder) => ({ ...reminder, type })),
        ),
      ];
    }),
  );
}

/**
 * Reminds `worker` in `trx`, under their lock, of each Requirement due on
 * `today` with no reminder yet: resolves to how many.
 */
async function remindWorker(
  trx: Transaction<DB>,
  worker: RequiredWorker,
  today: string,
): Promise<number> {
  // As writes of Time off take it: one booked meanwhile is read as booked.
  await lockWorker(trx, worker.id);
  const due = await requirementsDue(trx, worker, today);
  let reminded = 0;
  for (const { requirement, bounds, lastDayToStart, type } of due) {
    const inCalendarDays = type.dayCount !== undefined;
    const sent = await trx
      .insertInto("requirementReminders")
      .values({
        workerId: worker.id,
        typeId: type.typeId,
        requirementId: requirement.rule.id,
        leaveYearFirstDay: bounds.start,
      })
      .onConflict((conflict) => conflict.doNothing())
      .returning("workerId")
      .executeTakeFirst();
    if (!sent) continue;
    await addToOutbox(trx, {
      source: timeSource,
      detailType: requirementNotYetBookedDetailType,
      detail: {
        id: newId(),
        by: SYSTEM,
        workerId: worker.id,
        workerName: worker.name,
        typeId: type.typeId,
        typeName: type.typeName,
        leaveYear: { firstDay: bounds.start, lastDay: bounds.end },
        rule: ruleText(
          { ...requirement.rule, length: requirement.length },
          [],
          inCalendarDays,
        ),
        ...(asksForBlock(requirement)
          ? requirement.season && { season: requirement.season }
          : {
              stillToBook: ruleLengthText(
                shownProgressOf(requirement).toBook,
                inCalendarDays,
              ),
            }),
        lastStart: lastDayToStart,
        paths: { worker: "/my-time-off", approvers: `/team/${worker.id}` },
      },
    } satisfies RequirementNotYetBookedEvent);
    reminded += 1;
  }
  return reminded;
}
