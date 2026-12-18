// Approving a Pay group's Drafts: each becomes Live, the next version of
// its period, Superseding the Live one before it (ADR 0057). Or
// discarding them.
import type { Author, Result } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { todayInUtc, type PayPeriod } from "../lib/schedules/pay-periods.ts";
import {
  regularCycleOf,
  sameCycle,
  type CycleKey,
  type ScheduleKey,
} from "../lib/schedules/schedule-keys.ts";
import { ulid } from "../lib/ulid.ts";

import { recalculateDrafts } from "./schedule-recalculation.server.ts";
import {
  addScheduleChange,
  discardDrafts,
  discardReasons,
  listSchedulesIn,
  lockPayGroupSchedules,
  type PayGroupLockRefusal,
  type PeriodSchedules,
} from "./schedule-records.server.ts";
import { inTransaction } from "./writes.server.ts";

/** A Draft approved: its period's first day and the version it became. */
export interface Approved {
  first: string;
  number: number;
}

/**
 * Why nothing was approved: the Pay group is unknown, it or its Legal
 * Entity is Archived, a chosen period is wholly past (UTC), or a chosen
 * Draft isn't one of its Drafts any more (replaced, discarded or approved
 * since the page loaded). Out of date Drafts are refused apart, named
 * (`OutOfDateRefusal`).
 */
export type ApproveRefusal = PayGroupLockRefusal | "periodPast" | "changed";

/** Nothing approved, as these chosen Drafts' periods are Out of date. */
export interface OutOfDateRefusal {
  ok: false;
  failure: "outOfDate";
  outOfDate: PayPeriod[];
}

export type ApproveSchedulesResult =
  Result<Approved[], ApproveRefusal> | OutOfDateRefusal;

/**
 * The Cycles of the Pay group `payGroupId` whose Drafts approving and
 * discarding choose among: its Regular cycle.
 */
const cyclesOf = (payGroupId: string): CycleKey[] => [
  regularCycleOf(payGroupId),
];

/** A Pay period whose Draft was chosen, with its Schedule key. */
interface ChosenPeriod extends PeriodSchedules {
  key: ScheduleKey;
}

/**
 * The Pay group's periods whose Drafts are `draftIds`, of any of its
 * Cycles, each by its Schedule key, in `trx`, once it holds the Pay
 * group's row lock: a refusal should it be unknown or Archived, or any id
 * not be one of its Drafts now.
 */
async function chosenPeriods(
  trx: Transaction<DB>,
  payGroupId: string,
  draftIds: readonly string[],
): Promise<Result<ChosenPeriod[], PayGroupLockRefusal | "changed">> {
  const refused = await lockPayGroupSchedules(trx, payGroupId);
  if (refused) return { ok: false, failure: refused };
  const chosen = new Set(draftIds);
  const periods: ChosenPeriod[] = [];
  for (const cycle of cyclesOf(payGroupId)) {
    for (const period of await listSchedulesIn(trx, cycle)) {
      if (period.draft && chosen.has(period.draft.id)) {
        periods.push({ ...period, key: { cycle, first: period.first } });
      }
    }
  }
  if (periods.length !== chosen.size) return { ok: false, failure: "changed" };
  return { ok: true, value: periods };
}

/**
 * Approves the Pay group `payGroupId`'s Drafts `draftIds`, by `author`,
 * together in one transaction, once it holds the Pay group's row lock:
 * each becomes Live, numbered on from its period's last version (from 1),
 * and the Live Schedule it replaces, if any, Superseded. Each gets an
 * `approved` Change, from the Superseded dates, if any, to its own, each
 * with its number. Order and gaps don't matter. Nothing is approved if
 * any refusal applies, nor if any chosen Draft, recalculated, is Out of
 * date. The approved, by period.
 */
export async function approveSchedules(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  draftIds: readonly string[],
): Promise<ApproveSchedulesResult> {
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return inTransaction(db, async (trx) => {
    const chosen = await chosenPeriods(trx, payGroupId, draftIds);
    if (!chosen.ok) return chosen;
    const periods = chosen.value;
    const today = todayInUtc();
    if (periods.some(({ last }) => last < today)) {
      return { ok: false, failure: "periodPast" };
    }
    const outOfDate = [];
    for (const cycle of cyclesOf(payGroupId)) {
      const ofCycle = periods.filter(({ key }) => sameCycle(key.cycle, cycle));
      outOfDate.push(
        ...(await recalculateDrafts(trx, cycle, ofCycle))
          .filter(({ draft }) => draft!.outOfDate)
          .map(({ first, last }) => ({ first, last })),
      );
    }
    if (outOfDate.length > 0) {
      return { ok: false, failure: "outOfDate", outOfDate };
    }

    const approvedAt = new Date();
    const approved: Approved[] = [];
    for (const { key, first, draft, versions } of periods) {
      const [latest] = versions;
      const live = latest?.state === "live" ? latest : undefined;
      if (live) {
        await trx
          .updateTable("schedules")
          .set({ state: "superseded" })
          .where("id", "=", live.id)
          .execute();
      }
      const number = (latest?.number ?? 0) + 1;
      await trx
        .updateTable("schedules")
        .set({ state: "live", number, approvedAt, approvedBy: author })
        .where("id", "=", draft!.id)
        .execute();
      await addScheduleChange(trx, {
        key,
        kind: "approved",
        by: author,
        before: live ? live.dates : null,
        after: draft!.dates,
        numbers: { before: live?.number, after: number },
      });
      approved.push({ first, number });
    }
    return { ok: true, value: approved };
  });
}

/** Why nothing was discarded: as for approving, but any period will do. */
export type DiscardRefusal = PayGroupLockRefusal | "changed";

export type DiscardSchedulesResult = Result<
  { first: string }[],
  DiscardRefusal
>;

/**
 * Discards the Pay group `payGroupId`'s Drafts `draftIds`, by `author`,
 * together in one transaction, once it holds the Pay group's row lock,
 * each with a `discarded` Change, "Discarded". Nothing is discarded if
 * the Pay group is unknown, it or its Legal Entity is Archived, or any id
 * isn't one of its Drafts now. The discarded, by period.
 */
export async function discardSchedules(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  draftIds: readonly string[],
): Promise<DiscardSchedulesResult> {
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return inTransaction(db, async (trx) => {
    const chosen = await chosenPeriods(trx, payGroupId, draftIds);
    if (!chosen.ok) return chosen;
    await discardDrafts(
      trx,
      author,
      chosen.value.map(({ key, draft }) => ({ key, ...draft! })),
      discardReasons.discarded,
    );
    return { ok: true, value: chosen.value.map(({ first }) => ({ first })) };
  });
}
