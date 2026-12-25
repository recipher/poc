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
  ruleText,
} from "../lib/scheduling.ts";
import { spanJudgedOver } from "../lib/requirements.ts";
import { announcesNothing, eachApart } from "./carry-overs.server.ts";
import { calendarFor, lockWorker } from "./time-off-core.server.ts";
import {
  createTimeOffReads,
  type WorkerPolicy,
} from "./time-off-reads.server.ts";
import { workersWithPolicies } from "./workers-in-use.server.ts";
import { readLeaveYears } from "./closed-years.server.ts";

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
 * The Requirements of `worker` due their reminder on `today`
 * (`requirementRemindersDue`), each with its Type, whether one was reminded
 * already or not.
 */
async function requirementsDue(
  db: Kysely<DB>,
  worker: Omit<RequiredWorker, "name">,
  today: string,
): Promise<(DueRequirement & { type: RuledType })[]> {
  const leaveYears = await readLeaveYears(db, worker, worker.leaveYear);
  const { bounds: current } = leaveYearHolding(leaveYears, today);
  // The Leave year before (and the one before that, where it's cut down)
  // to the one after, and the Season of the last,
  // which may run on past its end.
  const { start: from, end } = spanJudgedOver(leaveYears, current);
  const to = addMonths(end, 12);
  const [calendar, standing] = await Promise.all([
    calendarFor(db, worker.id, from, to),
    createTimeOffReads(db, SYSTEM, announcesNothing).standingTimeOff(
      worker.id,
      from,
      to,
    ),
  ]);
  if (!calendar) return [];
  return worker.types.flatMap((type) =>
    requirementRemindersDue({
      rules: type.rules,
      pieces: piecesOfType(standing, type.typeId, today),
      calendar,
      leaveYears,
      employed: type.employed,
      today,
    }).map((reminder) => ({ ...reminder, type })),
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
  for (const { requirement, bounds, lastStart, type } of due) {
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
