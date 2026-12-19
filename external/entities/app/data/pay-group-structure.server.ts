import type { Author } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { PayDateStructure, PayGroupStructure } from "../lib/pay-groups.ts";
import {
  regularCycleOf,
  type CycleKey,
} from "../lib/schedules/schedule-keys.ts";
import {
  discardEveryDraft,
  discardReasons,
  ofCycle,
} from "./schedule-records.server.ts";

/**
 * Whether the Cycle `cycle` has any Live or Superseded Schedule, past ones
 * included, which fixes its Pay frequency and Period start (ADR 0060, per
 * Cycle: ADR 0089). Other Cycles' don't count.
 */
async function hasLiveSchedules(db: Kysely<DB>, cycle: CycleKey) {
  const live = await db
    .selectFrom("schedules")
    .select("id")
    .where(ofCycle("schedules", cycle))
    .where("state", "<>", "draft")
    .limit(1)
    .executeTakeFirst();
  return live !== undefined;
}

/**
 * What the Cycle `cycle`'s own Schedules make of its Edit form (ADR 0060,
 * per Cycle): the Pay group's for its Regular cycle, a Supplementary
 * cycle's for one.
 */
export async function cycleStructureOf(
  db: Kysely<DB>,
  cycle: CycleKey,
): Promise<PayGroupStructure> {
  const [fixed, { drafts }] = await Promise.all([
    hasLiveSchedules(db, cycle),
    db
      .selectFrom("schedules")
      .select((eb) => eb.fn.countAll<string>().as("drafts"))
      .where(ofCycle("schedules", cycle))
      .where("state", "=", "draft")
      .executeTakeFirstOrThrow(),
  ]);
  return { fixed, drafts: Number(drafts) };
}

/** What the Pay group `payGroupId`'s Regular cycle's Schedules make of its Edit form. */
export const payGroupStructureOf = (db: Kysely<DB>, payGroupId: string) =>
  cycleStructureOf(db, regularCycleOf(payGroupId));

/**
 * What saving the Cycle `cycle` from `current` to `next` does to its
 * Schedules, in `trx`, once the caller holds its Pay group's row lock: a
 * new Pay frequency or Period start is refused (`structureFixed`) once it
 * has a Live Schedule of its own, and otherwise discards every one of its
 * Drafts, each with a `discarded` Change, as their periods may no longer
 * exist (ADR 0060, per Cycle).
 */
export async function applyStructureChange(
  trx: Transaction<DB>,
  author: Author,
  cycle: CycleKey,
  current: Pick<PayDateStructure, "frequency" | "periodStart">,
  next: Pick<PayDateStructure, "frequency" | "periodStart">,
): Promise<"structureFixed" | undefined> {
  if (
    current.frequency === next.frequency &&
    current.periodStart === next.periodStart
  ) {
    return undefined;
  }
  if (await hasLiveSchedules(trx, cycle)) return "structureFixed";
  await discardEveryDraft(trx, author, cycle, discardReasons.structureChanged);
  return undefined;
}
