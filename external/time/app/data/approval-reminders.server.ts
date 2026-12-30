import { newId, SYSTEM } from "@poc/db";
import {
  timeOffAwaitingApprovalDetailType,
  timeSource,
  type TimeOffAwaitingApprovalEvent,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type ApprovalReminder,
  approvalReminderDue,
} from "../lib/approval-reminders.ts";
import { approvalOf } from "../lib/approval-steps.ts";
import { groupedBy } from "../lib/grouped.ts";
import { eachApart } from "./carry-overs.server.ts";
import { unitOf } from "./counted-in.server.ts";
import { lockedTimeOff } from "./time-off-change.server.ts";
import {
  minutesOf,
  requestStepsOf,
  timeOffRecordOf,
  totalOf,
} from "./time-off-core.server.ts";

/** A Requested request whose Approvers are due a reminder. */
interface DueRequest {
  id: string;
  workerId: string;
  workerName: string;
  /** When it reached its step, or was made, if that wasn't kept. */
  atStepSince: Date;
  reminder: ApprovalReminder;
}

/**
 * Sends the reminders due on `today` (`approvalReminderDue`) of every
 * Requested request, Leave or Absence, of a Worker Time holds: each in its
 * own transaction, under the Worker's lock (ADR 0067), an
 * `approval_reminders` row and a `Time off awaiting approval` by System in
 * the outbox, with no Change. Whom it tells is for the Inbox to find. Those
 * sent at an earlier step, or before the request started again, don't count,
 * but no request is reminded twice in a day. Resolves to how many it sent.
 * One's failure is logged and the rest carry on; then it rejects, so that
 * the run shows, and the next run reminds of them.
 */
export async function remindApprovers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  return eachApart(
    db,
    await requestsDue(db, today),
    (trx, request) => remindOf(trx, request, today),
    {
      failure: ({ id }) => `Couldn't remind Approvers of request ${id}`,
      summary: (failed, reminded) =>
        `Couldn't remind Approvers of ${failed} request${failed === 1 ? "" : "s"}, after ${reminded} reminders: the next run reminds them.`,
    },
  );
}

/** The requests due a reminder on `today`, or only the one with `id`. */
async function requestsDue(
  on: Kysely<DB>,
  today: string,
  id?: string,
): Promise<DueRequest[]> {
  const waiting = await on
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .select((eb) => [
      "timeOff.id",
      "timeOff.workerId",
      "timeOff.firstDay",
      "workerCopies.name as workerName",
      eb.fn
        .coalesce("timeOff.atStepSince", "timeOff.createdAt")
        .as("atStepSince"),
    ])
    .where("timeOff.state", "=", "requested")
    .$if(id !== undefined, (query) => query.where("timeOff.id", "=", id!))
    .orderBy("timeOff.id")
    .execute();
  const sent = groupedBy(
    await on
      .selectFrom("approvalReminders")
      .innerJoin("timeOff", "timeOff.id", "approvalReminders.timeOffId")
      .select([
        "approvalReminders.timeOffId",
        "approvalReminders.remindedOn as on",
        "approvalReminders.reminder",
        "approvalReminders.atStepSince",
      ])
      .where("timeOff.state", "=", "requested")
      .$if(id !== undefined, (query) => query.where("timeOff.id", "=", id!))
      .orderBy("approvalReminders.remindedOn")
      .execute(),
    ({ timeOffId }) => timeOffId,
    (its) => its,
  );
  return waiting.flatMap(({ firstDay, ...request }) => {
    const { atStepSince } = request;
    const reminder = approvalReminderDue({
      since: atStepSince.toISOString().slice(0, 10),
      firstDay,
      sent: (sent.get(request.id) ?? []).filter(
        (each) => each.atStepSince.getTime() === atStepSince.getTime(),
      ),
      today,
    });
    return reminder ? [{ ...request, reminder }] : [];
  });
}

async function remindOf(
  trx: Transaction<DB>,
  { id, workerId }: DueRequest,
  today: string,
): Promise<number> {
  // As writes of Time off take it: one decided meanwhile is read as decided.
  const request = await lockedTimeOff(trx, { id, workerId });
  const [due] = await requestsDue(trx, today, id);
  if (!request || !due) return 0;
  const { atStepSince, reminder, workerName } = due;
  const sent = await trx
    .insertInto("approvalReminders")
    .values({ timeOffId: id, remindedOn: today, atStepSince, reminder })
    .onConflict((conflict) => conflict.doNothing())
    .returning("timeOffId")
    .executeTakeFirst();
  if (!sent) return 0;
  const { counted, typeName } = request;
  await addToOutbox(trx, {
    source: timeSource,
    detailType: timeOffAwaitingApprovalDetailType,
    detail: {
      id: newId(),
      by: SYSTEM,
      timeOff: timeOffRecordOf(request, totalOf(counted), minutesOf(counted)),
      approval: approvalOf(requestStepsOf(request, counted)),
      reminder,
      workerName,
      typeName,
      unit: await unitOf(trx, request),
    },
  } satisfies TimeOffAwaitingApprovalEvent);
  return 1;
}
