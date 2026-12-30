import type { Author, Result } from "@poc/db";
import { writeThenDrain } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { yearlyJoins } from "../lib/balances.ts";
import { addMonths, isIsoDate } from "../lib/days.ts";
import { thisYearAndNext } from "../lib/entitlements.ts";
import { leaveYearHolding, type WorkerLeaveYears } from "../lib/leave-year.ts";
import type { LeaveYearUnit } from "../lib/policies.ts";
import {
  isYearlyAmount,
  type YearlyAdditionPreview,
} from "../lib/yearly-additions.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { rolledBack } from "./switch-effects.server.ts";
import {
  isYearClosed,
  lockedTypePerLeaveYear,
} from "./types-per-leave-year.server.ts";
import {
  type HeldYearlyAddition,
  insertYearlyAddition,
} from "./yearly-additions.server.ts";

export interface NewYearlyAddition {
  workerId: string;
  typeId: string;
  /** The one it's to be made for: refused once the Worker is in another. */
  country: string;
  unit: LeaveYearUnit;
  /** Above 0: days in halves, whole calendar days, or whole minutes for hours. */
  amount: number;
  /** The first days of its first and last Leave years. */
  firstYearStart: string;
  /** Null for no end, and undefined, which is refused, where nobody has said. */
  lastYearStart: string | null | undefined;
  reason: string;
}

export type YearlyAdditionFailure =
  | "amount"
  | "noReason"
  | "endNotChosen"
  | "lastBeforeFirst"
  | "yearEnded"
  | "notALeaveYear"
  | "countryMoved"
  | "workerNotFound"
  | "typeNotCounted"
  | "wrongUnit";

export type AddYearlyAdditionResult = Result<
  HeldYearlyAddition,
  YearlyAdditionFailure
>;

export type PreviewYearlyAdditionResult = Result<
  YearlyAdditionPreview,
  YearlyAdditionFailure
>;

/** Whether one of `leaveYears` starts on `day`, within a century of `today`. */
export const startsALeaveYear = (
  leaveYears: WorkerLeaveYears,
  day: string,
  today: string,
) =>
  isIsoDate(day) &&
  day <= addMonths(today, 1200) &&
  leaveYearHolding(leaveYears, day).bounds.start === day;

async function add(
  trx: Transaction<DB>,
  author: Author,
  input: NewYearlyAddition,
  today: string,
): Promise<AddYearlyAdditionResult> {
  const { workerId, typeId, unit, amount, firstYearStart, lastYearStart } =
    input;
  if (!isYearlyAmount(unit, amount)) return { ok: false, failure: "amount" };
  const reason = input.reason.trim();
  if (reason === "") return { ok: false, failure: "noReason" };
  if (lastYearStart === undefined) {
    return { ok: false, failure: "endNotChosen" };
  }
  const found = await lockedTypePerLeaveYear(trx, input);
  if (!found.ok) return found;
  const { country, leaveYears, dayCount } = found.value;
  if (country !== input.country) return { ok: false, failure: "countryMoved" };
  // One that doesn't start one now was chosen before their Leave years moved.
  if (
    !startsALeaveYear(leaveYears, firstYearStart, today) ||
    (lastYearStart !== null &&
      !startsALeaveYear(leaveYears, lastYearStart, today))
  ) {
    return { ok: false, failure: "notALeaveYear" };
  }
  if (lastYearStart !== null && lastYearStart < firstYearStart) {
    return { ok: false, failure: "lastBeforeFirst" };
  }
  if (
    firstYearStart < leaveYearHolding(leaveYears, today).bounds.start ||
    (await isYearClosed(trx, input, firstYearStart))
  ) {
    return { ok: false, failure: "yearEnded" };
  }
  return {
    ok: true,
    value: await insertYearlyAddition(
      trx,
      {
        workerId,
        typeId,
        country,
        unit,
        ...(dayCount && { dayCount }),
        days: amount,
        firstYearStart,
        lastYearStart,
        reason,
      },
      author,
    ),
  };
}

/**
 * Makes a Yearly addition (ADR 0124) as `author`, with its Added Change. As an
 * Adjustment, it's never announced.
 */
export const addYearlyAddition = (
  db: Kysely<DB>,
  author: Author,
  input: NewYearlyAddition,
  today: string,
): Promise<AddYearlyAdditionResult> =>
  writeThenDrain(db, undefined, (trx) => add(trx, author, input, today));

/** The Worker's Entitlements of the Type, this Leave year and next, where it counts per Leave year for them. */
export async function entitledNow(
  db: Kysely<DB>,
  { workerId, typeId }: { workerId: string; typeId: string },
  today: string,
): Promise<
  { figures: YearlyAdditionPreview; unit: LeaveYearUnit } | undefined
> {
  const found = await leaveYearFigures(db, [workerId], {
    today,
    years: thisYearAndNext(today),
  });
  const [current, next] = found
    .get(workerId)!
    .years.map(({ balances }) =>
      balances.find(({ type }) => type.id === typeId),
    );
  return current && next
    ? {
        figures: {
          current: yearlyJoins(current.entitlement),
          next: yearlyJoins(next.entitlement),
          ...((current.forNextYear || next.forNextYear) && {
            forNextYear: true,
          }),
        },
        unit: current.unit,
      }
    : undefined;
}

/**
 * What making `input` would bring the Entitlement to, this Leave year and
 * next, as saving makes it: only that says what cuts it with the Allowance.
 */
export const previewYearlyAddition = (
  db: Kysely<DB>,
  author: Author,
  input: Omit<NewYearlyAddition, "reason">,
  today: string,
): Promise<PreviewYearlyAdditionResult> =>
  rolledBack(db, async (trx) => {
    const reason = "A preview";
    const added = await add(trx, author, { ...input, reason }, today);
    if (!added.ok) return added;
    const { figures } = (await entitledNow(trx, input, today))!;
    return { ok: true, value: figures };
  });
