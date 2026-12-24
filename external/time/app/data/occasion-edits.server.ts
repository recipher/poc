/**
 * Putting an Occasion right (ADR 0103): its date and its Case, changed as
 * `mayEditOccasion` lets the Worker or an Approver. Its Time off stays as it
 * is, and nothing is announced: another open page shows it on its next load.
 */
import type { Author, Result } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { isSameCase } from "../lib/cases.ts";
import { partsOf } from "../lib/days.ts";
import {
  type CaseKept,
  casesToChangeTo,
  type FixedOccasionSetting,
  mayEditOccasion,
  type OccasionRole,
} from "../lib/occasions.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import {
  lockedOccasion,
  type LockedOccasion,
  settingsToFix,
  writeOccasionEdit,
} from "./occasions.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { createTimeData } from "./workers.server.ts";

/**
 * A change to the Worker with `workerId`'s Occasion `id`: the date it
 * becomes on, and the Case it's to have, or none to leave that as it is.
 */
export interface OccasionEdit {
  id: string;
  workerId: string;
  date: string;
  caseName?: string;
}

/**
 * What a change did: made it, or refused it, because the Worker has no such
 * Occasion (`notFound`), they're Archived (`workerArchived`), the Worker may
 * change it no more (`notAllowed`), its Case can't be changed (`CaseKept`),
 * today's Policy doesn't list that Case (`caseNotFound`), or it changes
 * nothing (`unchanged`).
 */
export type EditOccasionResult = Result<
  LockedOccasion,
  | "notFound"
  | "workerArchived"
  | "notAllowed"
  | CaseKept
  | "caseNotFound"
  | "unchanged"
>;

/** What `createOccasionEdits` gives. */
export interface OccasionEdits {
  /**
   * Changes the Occasion as `role`, by the User, with its Edited Change,
   * under the Worker's advisory lock, as writes to their Time off take. A
   * changed Case fixes the setting afresh from today's Effective Policy; a
   * date alone keeps the one it has, as does the Case it has already.
   * Refused as `EditOccasionResult` says. Which `role` the User has is the
   * caller's to ask.
   */
  editOccasion(
    input: OccasionEdit,
    role: OccasionRole,
  ): Promise<EditOccasionResult>;
}

/** Occasions changed as `author`. */
export function createOccasionEdits(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): OccasionEdits {
  const edit = async (
    trx: Transaction<DB>,
    { id, workerId, date, caseName }: OccasionEdit,
    role: OccasionRole,
  ): Promise<EditOccasionResult> => {
    await lockWorker(trx, workerId);
    // Read under the lock, so nothing that's judged here changes meanwhile.
    const found = await createTimeOffReads(trx, author, publisher).workerPolicy(
      workerId,
    );
    const current = found && (await lockedOccasion(trx, { id, workerId }));
    if (!current) return { ok: false, failure: "notFound" };
    const { worker, policy } = found;
    if (worker.archived) return { ok: false, failure: "workerArchived" };
    const settings = policy.types.find(
      ({ type }) => type.id === current.typeId,
    )?.settings;
    const approved = await trx
      .selectFrom("timeOff")
      .select("id")
      .where("occasionId", "=", id)
      .where("state", "=", "approved")
      .limit(1)
      .executeTakeFirst();
    const may = mayEditOccasion(
      { approved: approved !== undefined },
      { role, archived: false, needsApproval: settings?.approval ?? true },
    );
    if (!may) return { ok: false, failure: "notAllowed" };

    const its = current.setting.caseName;
    let setting: FixedOccasionSetting | undefined;
    if (
      caseName !== undefined &&
      (its === undefined || !isSameCase(caseName, its))
    ) {
      const calendar = await createTimeData(trx).workingCalendarInput(
        workerId,
        [partsOf(date).year],
      );
      if (!calendar) return { ok: false, failure: "notFound" };
      const { workingWeek } = workingCalendarOf(calendar);
      const to = casesToChangeTo(
        current.setting,
        settings?.counting.per === "occasion"
          ? settingsToFix(settings.counting, policy, workingWeek)
          : undefined,
      );
      if ("kept" in to) return { ok: false, failure: to.kept };
      setting = to.others.find((one) => one.caseName === caseName);
      if (!setting) return { ok: false, failure: "caseNotFound" };
    }
    if (!setting && date === current.date) {
      return { ok: false, failure: "unchanged" };
    }
    const value = await writeOccasionEdit(trx, author, workerId, current, {
      date,
      ...(setting && { setting }),
    });
    return { ok: true, value };
  };
  return {
    editOccasion: (input, role) =>
      db.transaction().execute((trx) => edit(trx, input, role)),
  };
}
