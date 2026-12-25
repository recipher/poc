// The Requirement reminders (ADR 0074, ADR 0079): a Worker, and through
// the Inbox their Approvers, is told once per Requirement and Leave year,
// 28 days before the last day its Block could start, of a Requirement not
// yet booked. `TimeCarryOverJob` sends them by `remindRequirements`, after
// the Carry-overs' own; the Inbox does the rest. A Requirement has no row
// of its own per Worker and year to mark, so the ones reminded are kept
// in `requirement_reminders`, never deleted.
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
import {
  leaveYearAfter,
  leaveYearHolding,
  leaveYearsOf,
} from "../lib/leave-year.ts";
import { type LeaveYear, waitingPeriodIn } from "../lib/policies.ts";
import { requirementRemindersDue } from "../lib/requirement-reminders.ts";
import {
  isRequirement,
  piecesOfType,
  type RuleEmployment,
  ruleText,
  type SchedulingRule,
} from "../lib/scheduling.ts";
import { leaveYearsReaching } from "../lib/requirements.ts";
import { announcesNothing, eachApart } from "./carry-overs.server.ts";
import { calendarFor, lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { workersWithPolicies } from "./workers-in-use.server.ts";
import { readClosedYears } from "./closed-years.server.ts";

/** A Worker in use with Requirements in their Effective Policy today. */
interface RequiredWorker {
  id: string;
  name: string;
  startDate: string;
  leaveYear: LeaveYear;
  types: {
    id: string;
    name: string;
    rules: readonly SchedulingRule[];
    employed: RuleEmployment;
  }[];
}

/**
 * Sends the reminders due on `today`: for every Worker in use, not
 * Archived and not left, each Requirement of a Type their Effective Policy
 * today counts per Leave year that applies to them in a Leave year and is
 * due its reminder (`requirementRemindersDue`: not yet booked, its last
 * start at most 28 days off and they're employed on it), with no row in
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
  const required = workers.flatMap(({ policy, ...row }): RequiredWorker[] => {
    const ruled = policy.types.flatMap(({ type, settings: { counting } }) =>
      counting.per === "leaveYear" &&
      (counting.schedulingRules ?? []).some(isRequirement)
        ? [
            {
              id: type.id,
              name: type.name,
              rules: counting.schedulingRules!,
              employed: {
                startDate: row.startDate,
                leavingDate: row.leavingDate,
                waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
              },
            },
          ]
        : [],
    );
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
  return eachApart(
    db,
    required,
    (trx, worker) => remindWorker(trx, worker, today),
    {
      failure: ({ id }) => `Couldn't remind Worker ${id} of Requirements`,
      summary: (failed, reminded) =>
        `Couldn't remind ${failed} Worker${failed === 1 ? "" : "s"} of Requirements, after ${reminded} reminders: the next run reminds them.`,
    },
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
  const leaveYears = leaveYearsOf({
    ...worker,
    carryOvers: (await readClosedYears(trx, [worker.id])).get(worker.id) ?? [],
  });
  const { bounds: current } = leaveYearHolding(leaveYears, today);
  // The Leave year before (and the one before that, where it's cut down)
  // to the one after, and the Season of the last,
  // which may run on past its end.
  const from = leaveYearsReaching(leaveYears, current).at(-1)!.bounds.start;
  const to = addMonths(leaveYearAfter(leaveYears, current).bounds.end, 12);
  const [calendar, standing] = await Promise.all([
    calendarFor(trx, worker.id, from, to),
    createTimeOffReads(trx, SYSTEM, announcesNothing).standingTimeOff(
      worker.id,
      from,
      to,
    ),
  ]);
  if (!calendar) return 0;
  const due = worker.types.flatMap((type) =>
    requirementRemindersDue({
      rules: type.rules,
      pieces: piecesOfType(standing, type.id, today),
      calendar,
      leaveYears,
      employed: type.employed,
      today,
    }).map((reminder) => ({ ...reminder, type })),
  );
  let reminded = 0;
  for (const { requirement, bounds, lastStart, type } of due) {
    const sent = await trx
      .insertInto("requirementReminders")
      .values({
        workerId: worker.id,
        typeId: type.id,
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
        typeId: type.id,
        typeName: type.name,
        leaveYear: { firstDay: bounds.start, lastDay: bounds.end },
        rule: ruleText({ ...requirement.rule, length: requirement.length }),
        ...(requirement.season && { season: requirement.season }),
        lastStart,
        paths: { worker: "/my-time-off", approvers: `/team/${worker.id}` },
      },
    } satisfies RequirementNotYetBookedEvent);
    reminded += 1;
  }
  return reminded;
}
