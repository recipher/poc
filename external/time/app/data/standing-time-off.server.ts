/**
 * Reads of Workers' Time off over dates of each one's own, in one go for as
 * many Workers as are asked: what a list of them reads no more queries for
 * than one of them.
 */
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { StandingDay } from "../lib/balances.ts";
import { standingStates, type TimeOffState } from "../lib/time-off.ts";
import { openSinceOf } from "./open-absence.server.ts";
import {
  type TimeOff,
  timeOffOf,
  timeOffQuery,
} from "./time-off-core.server.ts";
import { groupedBy } from "../lib/grouped.ts";

/** A Worker, and the days asked of them, `from` to `to`. */
export interface WorkerSpan {
  workerId: string;
  from: string;
  to: string;
}

/** The Workers of `spans`, and the first and last days any of them asks. */
export const reachOf = (spans: readonly WorkerSpan[]) => ({
  ofWorkers: sql<string>`any(${spans.map(({ workerId }) => workerId)}::text[])`,
  first: spans.reduce(
    (day, { from }) => (from < day ? from : day),
    spans[0]!.from,
  ),
  last: spans.reduce((day, { to }) => (to > day ? to : day), spans[0]!.to),
});

/** Each of `spans`' Workers with those of `rows` that are theirs and `within` it. */
const bySpan = <Row extends { workerId: string }>(
  spans: readonly WorkerSpan[],
  rows: readonly Row[],
  within: (row: Row, span: WorkerSpan) => boolean,
) => {
  const theirs = groupedBy(
    rows,
    ({ workerId }) => workerId,
    (row) => row,
  );
  return new Map(
    spans.map((span) => [
      span.workerId,
      (theirs.get(span.workerId) ?? []).filter((row) => within(row, span)),
    ]),
  );
};

/**
 * The Time off in `states` touching each of `spans`, a span a Worker, by
 * first day, with its Type: Open Absence too.
 */
export async function readTimeOffTouching<State extends TimeOffState>(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  states: readonly State[],
): Promise<Map<string, (TimeOff & { state: State })[]>> {
  if (spans.length === 0) return new Map();
  const { ofWorkers, first, last } = reachOf(spans);
  const rows = await timeOffQuery(db)
    .where("timeOff.workerId", "=", ofWorkers)
    .where("timeOff.state", "in", states)
    .where("timeOff.firstDay", "<=", last)
    .where((eb) =>
      eb.or([
        eb("timeOff.lastDay", "is", null),
        eb("timeOff.lastDay", ">=", first),
      ]),
    )
    .orderBy("timeOff.firstDay")
    .orderBy("timeOff.id")
    .execute();
  return bySpan(
    spans,
    // The query keeps only rows in `states`.
    rows.map(timeOffOf) as (TimeOff & { state: State })[],
    ({ firstDay, lastDay }, { from, to }) =>
      firstDay <= to && (lastDay === null || lastDay >= from),
  );
}

/**
 * Each counted day in each of `spans`, a span a Worker, of their Standing
 * Time off, as `TimeOffReads.standingDays` says. Open Absence's days since
 * its last write are read for those with some alone.
 */
export async function readStandingDays(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  today: string,
): Promise<Map<string, StandingDay[]>> {
  if (spans.length === 0) return new Map();
  const { ofWorkers, first, last } = reachOf(spans);
  const [rows, open] = await Promise.all([
    db
      .selectFrom("timeOffDays")
      .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
      .select([
        "timeOff.workerId",
        "timeOff.typeId",
        "timeOff.state",
        "timeOffDays.date",
        "timeOffDays.amount",
        "timeOffDays.minutes",
      ])
      .where("timeOff.workerId", "=", ofWorkers)
      .where("timeOff.state", "in", standingStates)
      // Time off for an Arrival or an Occasion counts against it alone,
      // in its own unit.
      .where("timeOff.arrivalId", "is", null)
      .where("timeOff.occasionId", "is", null)
      .where("timeOffDays.date", ">=", first)
      .where("timeOffDays.date", "<=", last)
      .orderBy("timeOffDays.date")
      .orderBy("timeOff.id")
      .execute(),
    openSinceOf(
      db,
      spans.map(({ workerId }) => workerId),
      today,
    ),
  ]);
  const within = ({ date }: { date: string }, { from, to }: WorkerSpan) =>
    date >= from && date <= to;
  const stored = bySpan(spans, rows, within);
  return new Map(
    spans.map((span) => {
      const days = stored.get(span.workerId)!.map((row) => ({
        typeId: row.typeId,
        state: row.state as StandingDay["state"],
        date: row.date,
        amount: Number(row.amount),
        minutes: row.minutes,
      }));
      const since = open.get(span.workerId);
      if (!since || since.open.occasionId !== null)
        return [span.workerId, days];
      const workedOut = since.days
        .filter((day) => within(day, span))
        .map(({ date, amount, minutes }) => ({
          typeId: since.open.typeId,
          state: "recorded" as const,
          date,
          amount,
          minutes,
        }));
      return [
        span.workerId,
        [...days, ...workedOut].sort((a, b) => a.date.localeCompare(b.date)),
      ];
    }),
  );
}
