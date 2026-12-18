import type { Author } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { PayDateStructure, PayGroupStructure } from "../lib/pay-groups.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys.ts";
import {
  discardEveryDraft,
  discardReasons,
  ofCycle,
} from "./schedule-records.server.ts";

/**
 * Whether the Pay group `payGroupId`'s Regular cycle has any Live or
 * Superseded Schedule, past ones included, which fixes its Pay frequency
 * and Period start (ADR 0060). Its Supplementary cycles' don't count.
 */
export async function hasLiveSchedules(db: Kysely<DB>, payGroupId: string) {
  const live = await db
    .selectFrom("schedules")
    .select("id")
    .where(ofCycle("schedules", regularCycleOf(payGroupId)))
    .where("state", "<>", "draft")
    .limit(1)
    .executeTakeFirst();
  return live !== undefined;
}

/** What the Pay group `payGroupId`'s Regular cycle's Schedules make of its Edit form. */
export async function payGroupStructureOf(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<PayGroupStructure> {
  const [fixed, { drafts }] = await Promise.all([
    hasLiveSchedules(db, payGroupId),
    db
      .selectFrom("schedules")
      .select((eb) => eb.fn.countAll<string>().as("drafts"))
      .where(ofCycle("schedules", regularCycleOf(payGroupId)))
      .where("state", "=", "draft")
      .executeTakeFirstOrThrow(),
  ]);
  return { fixed, drafts: Number(drafts) };
}

/**
 * What saving the Pay group `payGroupId` from `current` to `next` does to
 * its Schedules, in `trx`, once the caller holds its row lock: a new Pay
 * frequency or Period start is refused (`structureFixed`) once it has a
 * Live Schedule, and otherwise discards every Draft, each with a
 * `discarded` Change, as their periods may no longer exist (ADR 0060).
 */
export async function applyStructureChange(
  trx: Transaction<DB>,
  author: Author,
  payGroupId: string,
  current: Pick<PayDateStructure, "frequency" | "periodStart">,
  next: Pick<PayDateStructure, "frequency" | "periodStart">,
): Promise<"structureFixed" | undefined> {
  if (
    current.frequency === next.frequency &&
    current.periodStart === next.periodStart
  ) {
    return undefined;
  }
  if (await hasLiveSchedules(trx, payGroupId)) return "structureFixed";
  await discardEveryDraft(
    trx,
    author,
    regularCycleOf(payGroupId),
    discardReasons.structureChanged,
  );
  return undefined;
}
