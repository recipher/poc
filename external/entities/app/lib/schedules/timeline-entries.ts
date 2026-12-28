// The Schedules tab's rows, as its timeline and calendars show them: a
// Cycle's Pay period's or an Off-cycle's Schedule, its Draft's, else its
// Live one's, with its versions.
import { formatDate } from "@poc/ui/lib/date";

import type {
  TimelineCell,
  TimelineEntry,
} from "../../components/schedules-timeline";

import type { CalendarPeriod } from "./calendar";
import { movedInWords } from "./moves";
import { dayLabel } from "./pay-periods";
import {
  draftReviewOf,
  replacementOf,
  type ComparedSchedule,
} from "./replacement";
import type { MoveReason } from "./schedule";
import type { PeriodStatus } from "./status";

/** The Regular cycle's chip id. */
export const regularChip = "regular";

/** An Off-cycle's rows' Cycle, as the timeline tags them. */
export const offCycleTag = "Off-cycle";

/**
 * A row's key on the timeline: its Cycle's chip id and its period's first
 * day, or, for an Off-cycle's one row, its id and `""`.
 */
export const entryKeyOf = (cycleId: string, first: string) =>
  `${cycleId}/${first}`;

/** A Schedule's dates, each Milestone's, as the calculation left them. */
type ScheduleDates = readonly {
  milestone: string;
  gapAlone: string;
  landed: string;
}[];

/**
 * Each Milestone's cell, by name, from a Schedule's dates and why each
 * moved, as the Copy says now.
 */
const cellsOf = (dates: ScheduleDates, moves: readonly MoveReason[][] = []) =>
  Object.fromEntries(
    dates.map(
      ({ milestone, gapAlone, landed }, index): [string, TimelineCell] => [
        milestone,
        {
          date: dayLabel(landed),
          on: landed,
          ...(gapAlone !== landed && {
            moved: movedInWords(gapAlone, moves[index] ?? []),
          }),
        },
      ],
    ),
  );

/** A Draft, as a row shows it. */
type ShownDraft = ComparedSchedule & {
  id: string;
  dates: ScheduleDates;
  outOfDate: boolean;
};

/** A Live or Superseded version, as a row shows it. */
type ShownVersion = ComparedSchedule & {
  id: string;
  dates: ScheduleDates;
  number: number;
  state: "live" | "superseded";
  approvedAt: Date;
  approvedBy: { name: string };
};

/**
 * What a row shows of a Cycle's period's or an Off-cycle's Schedules: the
 * status of its Draft, else its Live version, its cells (the dates Live
 * holds beside those a Draft changes), its Draft reviewed against Live
 * (New, or Replaces version n, with its changed dates and inputs) and its
 * versions, newest first, each Milestone's moves as `moves` says, by
 * Schedule id. `toPayrollProvider`, for a member of a Payroll provider
 * alone, who's given only Live versions, it names no approver, one of our
 * staff, and links to no Pay run, as Track isn't theirs (ADR 0110).
 */
export function rowOf(
  draft: ShownDraft | undefined,
  versions: readonly ShownVersion[],
  moves: ReadonlyMap<string, MoveReason[][]>,
  { toPayrollProvider = false }: { toPayrollProvider?: boolean } = {},
) {
  const live = versions[0]?.state === "live" ? versions[0] : undefined;
  const replacement = draft && live && replacementOf(live, draft);
  const shownSchedule = draft ?? live;
  const cells =
    shownSchedule && cellsOf(shownSchedule.dates, moves.get(shownSchedule.id));
  for (const changed of replacement?.dates ?? []) {
    cells![changed.milestone]!.live = dayLabel(changed.live);
    cells![changed.milestone]!.liveOn = changed.live;
  }
  // What its status tooltip says.
  const periodStatus: PeriodStatus = draft
    ? { kind: "draft", replaces: live?.number, outOfDate: draft.outOfDate }
    : live
      ? { kind: "live", number: live.number }
      : { kind: "none" };
  return {
    status: (draft
      ? "draft"
      : live
        ? "live"
        : "none") as TimelineEntry["status"],
    periodStatus,
    cells,
    // The Live Schedule, shown, by id, which its Pay run in Track is
    // found by: none for a Draft, shown in its place.
    payRun: draft || toPayrollProvider ? undefined : live?.id,
    draft: draft && {
      ...draftReviewOf(draft, live),
      outOfDate: draft.outOfDate,
    },
    versions: versions.map((version) => ({
      number: version.number,
      // Only the Live version has a Pay run that tracks it.
      payRun:
        version.state === "live" && !toPayrollProvider ? version.id : undefined,
      state: version.state === "live" ? "Live" : "Superseded",
      approved: `Approved ${toPayrollProvider ? "" : `by ${version.approvedBy.name}, `}${formatDate(version.approvedAt.toISOString().slice(0, 10))}`,
      cells: cellsOf(version.dates, moves.get(version.id)),
    })),
  };
}

/** A row as the tab holds it: its timeline entry, by its period's first day. */
export type TabEntry = TimelineEntry & { first: string };

/** An entry's shown Schedule's dates, each Milestone's, in its set's order. */
export const datesOf = (entry: TabEntry) =>
  entry.milestones.flatMap(({ name, payDate }) => {
    const cell = entry.cells?.[name];
    return cell
      ? [
          {
            milestone: name,
            on: cell.on,
            payDate,
            live: cell.liveOn,
            moved: cell.moved,
          },
        ]
      : [];
  });

/**
 * The entries as the calendars show them, each by its key and Cycle, its
 * Schedule's Milestones in its set's order (none without one), a Draft
 * `unchosen` should it be.
 */
export function calendarPeriodsOf(
  entries: readonly TabEntry[],
  unchosen: (draftId: string) => boolean,
): CalendarPeriod[] {
  return entries.map((entry) => ({
    key: entry.key,
    cycle: entry.cycle,
    first: entry.first,
    label: entry.label,
    status: entry.periodStatus,
    unchosen: entry.draft !== undefined && unchosen(entry.draft.id),
    dates: datesOf(entry),
  }));
}
