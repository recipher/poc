import { scheduledPayRunPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Checkbox } from "@poc/ui/components/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useEffect, useRef, useState, type Ref } from "react";

import { dateOf, toneOf, tones } from "../lib/schedules/calendar";
import { clashInWords } from "../lib/schedules/clashes";
import { dayLabel } from "../lib/schedules/pay-periods";
import { ClashMark } from "./schedules-calendar";
import {
  statusColour,
  statusInWords,
  type PeriodStatus,
} from "../lib/schedules/status";

/**
 * A Milestone's date on the timeline: its landed date, the Live one it
 * replaces, if it does, and where and why it moved, if it did.
 */
export interface TimelineCell {
  date: string;
  /** Its landed date, ISO. */
  on: string;
  live?: string;
  /** The Live date it replaces, ISO. */
  liveOn?: string;
  moved?: string;
}

/**
 * A Cycle as the timeline tags its Schedules: its name and swatch, and
 * whether it's Archived, its Schedules read-only.
 */
export interface TimelineCycle {
  id: string;
  name: string;
  /** Its swatch's classes (`cycleSwatchesOf`). */
  swatch: string;
  archived?: boolean;
}

/** A Milestone of a Cycle's set, in its order: the chain's links. */
export interface TimelineMilestone {
  name: string;
  payDate: boolean;
}

/**
 * One row of the timeline: a Pay period of a Cycle, with the Schedule it
 * shows (its Draft's, or else its Live one's), none should it have none,
 * and its versions, newest first.
 */
export interface TimelineEntry {
  /** Its key on the timeline, which focusing it names. */
  key: string;
  cycle: TimelineCycle;
  label: string;
  /** The period's last day, ISO, placing it while it has no Pay date. */
  last: string;
  status: "draft" | "live" | "none";
  /**
   * Shown with no Schedule too, as an Off-cycle's one row is: Periods
   * without a schedule is for a Cycle's periods, and an Off-cycle saved
   * with no Draft is still to be generated again.
   */
  alwaysShown?: boolean;
  periodStatus: PeriodStatus;
  /** The Cycle's Milestones, in order. */
  milestones: readonly TimelineMilestone[];
  cells?: Record<string, TimelineCell> | undefined;
  /**
   * The id of the Live Schedule it shows, whose Pay run in Track it links
   * to: none while it shows a Draft, or no Schedule.
   */
  payRun?: string | undefined;
  draft?:
    | {
        id: string;
        review: string;
        inputs: readonly string[];
        outOfDate: boolean;
      }
    | undefined;
  versions: readonly {
    number: number;
    /** Its id, while it's Live, whose Pay run in Track it links to. */
    payRun?: string | undefined;
    state: string;
    approved: string;
    cells: Record<string, TimelineCell>;
  }[];
}

/** The landed Pay date (ISO) of `cells`, should they have one. */
const payOnOf = (
  milestones: readonly TimelineMilestone[],
  cells: Record<string, TimelineCell> | undefined,
) => {
  const payDate = milestones.find(({ payDate }) => payDate);
  return payDate && cells?.[payDate.name]?.on;
};

/** Where an entry sits: its Pay date, or else its period's last day. */
const placeOf = (entry: TimelineEntry) =>
  payOnOf(entry.milestones, entry.cells) ?? entry.last;

const monthHeading = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * The entries in order of their Pay dates (a period without a Schedule by
 * its last day), grouped by month: each month's ISO first day with its
 * entries.
 */
function timelineMonths(
  entries: readonly TimelineEntry[],
): [string, TimelineEntry[]][] {
  const sorted = entries
    .map((entry) => ({ entry, on: placeOf(entry) }))
    .sort((a, b) => a.on.localeCompare(b.on));
  const months = new Map<string, TimelineEntry[]>();
  for (const { entry, on } of sorted) {
    const month = `${on.slice(0, 7)}-01`;
    months.set(month, [...(months.get(month) ?? []), entry]);
  }
  return [...months];
}

/**
 * The one timeline: every entry, by Pay date and grouped by month, those
 * without a Schedule only should `withoutSchedules` be set, or should they
 * be `alwaysShown`. Each Draft
 * `choosable` has a checkbox, the header's choosing or unchoosing them
 * all. Choosing a period that has a Live Schedule opens its versions
 * beneath it. The entry `focus`, should there be one, is scrolled to and
 * ringed, its versions open. A chip on a day of `clashes` (ISO) has a
 * warning marker.
 */
export function SchedulesTimeline({
  entries,
  withoutSchedules,
  choosable,
  chosen,
  onChosen,
  focus,
  clashes = new Set(),
}: {
  entries: readonly TimelineEntry[];
  withoutSchedules: boolean;
  choosable: ReadonlySet<string>;
  chosen: ReadonlySet<string>;
  onChosen: (chosen: ReadonlySet<string>) => void;
  focus: string | undefined;
  clashes?: ReadonlySet<string>;
}) {
  const [open, setOpen] = useState(focus);
  const focused = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    focused.current?.scrollIntoView({ block: "center" });
  }, []);

  const allChosen = [...choosable].every((id) => chosen.has(id));
  const noneChosen = ![...choosable].some((id) => chosen.has(id));

  function choose(id: string, on: boolean) {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    onChosen(next);
  }

  const months = timelineMonths(
    withoutSchedules
      ? entries
      : entries.filter((entry) => entry.status !== "none" || entry.alwaysShown),
  );

  return (
    <TooltipProvider>
      <Table aria-label="Schedules" className="rounded-md border">
        <TableHeader>
          <TableRow>
            <TableHead className="w-1 p-0">
              <span className="sr-only">Status</span>
            </TableHead>
            <TableHead className="w-8 px-2">
              {choosable.size > 0 ? (
                <Checkbox
                  aria-label="Choose all"
                  checked={
                    allChosen ? true : noneChosen ? false : "indeterminate"
                  }
                  // Mixed or none chooses every Draft; all, none.
                  onCheckedChange={() =>
                    onChosen(allChosen ? new Set() : new Set(choosable))
                  }
                />
              ) : (
                <span className="sr-only">Chosen</span>
              )}
            </TableHead>
            <TableHead>Pay date</TableHead>
            <TableHead>Cycle</TableHead>
            <TableHead>Schedule</TableHead>
            <TableHead className="w-full">Milestones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {months.map(([month, inMonth]) => (
            <Fragment key={month}>
              <TableRow data-month className="bg-muted/60 hover:bg-muted/60">
                <TableCell
                  colSpan={6}
                  className="py-1 text-xs font-semibold text-muted-foreground uppercase"
                >
                  {monthHeading.format(dateOf(month))}
                </TableCell>
              </TableRow>
              {inMonth.map((entry) => {
                const draftId = entry.draft?.id;
                return (
                  <TimelineRow
                    key={entry.key}
                    entry={entry}
                    choice={
                      draftId !== undefined && choosable.has(draftId)
                        ? {
                            chosen: chosen.has(draftId),
                            onChoose: (on) => choose(draftId, on),
                          }
                        : undefined
                    }
                    opened={entry.versions.length > 0 && open === entry.key}
                    onOpen={(opened) => setOpen(opened ? entry.key : undefined)}
                    focused={focus === entry.key}
                    clashes={clashes}
                    rowRef={focus === entry.key ? focused : undefined}
                  />
                );
              })}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </TooltipProvider>
  );
}

/**
 * One Schedule's row: its status stripe; a checkbox, should it have a
 * `choice`; its Pay date; its Cycle, by swatch and name; its Pay period,
 * with its status in a tooltip and beneath it its review (New, or
 * Replaces version n, and each changed input named), or its status, and
 * a link to its Pay run in Track while it shows a Live Schedule; and its
 * Milestones as a chain of `Name date` chips, the Pay date's bold. Should
 * it have versions, its label opens them beneath it, `opened`, the Live
 * one linking to its Pay run too.
 * Its chips on a day of `clashes` (ISO) have a warning marker. Needs a
 * `TooltipProvider` about it.
 */
export function TimelineRow({
  entry,
  choice,
  opened,
  onOpen,
  focused,
  clashes = new Set(),
  rowRef,
}: {
  entry: TimelineEntry;
  choice?: { chosen: boolean; onChoose: (on: boolean) => void } | undefined;
  opened: boolean;
  onOpen: (opened: boolean) => void;
  focused: boolean;
  clashes?: ReadonlySet<string>;
  rowRef?: Ref<HTMLTableRowElement> | undefined;
}) {
  const status = statusInWords(entry.periodStatus);
  const opens = entry.versions.length > 0;
  const payOn = payOnOf(entry.milestones, entry.cells);
  const stripe =
    entry.periodStatus.kind === "none"
      ? undefined
      : tones[toneOf(entry.periodStatus)].stripe;
  return (
    <>
      <TableRow
        ref={rowRef}
        data-status={entry.status}
        data-out-of-date={entry.draft?.outOfDate || undefined}
        data-focused={focused || undefined}
        className={cn(
          entry.status === "none" && "bg-muted/40 text-muted-foreground",
          opened && "bg-muted",
          focused && "ring-2 ring-sky-400 ring-inset",
        )}
      >
        <TableCell className={cn("w-1 p-0", stripe)}>
          {/* A table cell's width is only a hint: something 4px wide keeps
              a wide row from squeezing the stripe away. */}
          <div aria-hidden className="w-1" />
          <span className="sr-only">{status}</span>
        </TableCell>
        <TableCell className="w-8 px-2 align-top">
          {choice && (
            <Checkbox
              className="mt-0.5"
              aria-label={`Choose ${entry.label}`}
              checked={choice.chosen}
              onCheckedChange={(on) => choice.onChoose(on === true)}
            />
          )}
        </TableCell>
        <TableCell
          data-pay-on
          className="align-top font-medium whitespace-nowrap"
        >
          {payOn && dayLabel(payOn)}
        </TableCell>
        <TableCell data-cycle className="align-top whitespace-nowrap">
          <CycleTag cycle={entry.cycle} />
        </TableCell>
        <TableCell data-pay-period className="align-top whitespace-normal">
          <div className="w-max max-w-56">
            <Tooltip>
              <TooltipTrigger asChild>
                {opens ? (
                  <button
                    type="button"
                    aria-expanded={opened}
                    onClick={() => onOpen(!opened)}
                    className="block max-w-full cursor-pointer truncate text-left hover:underline"
                  >
                    <span data-label>{entry.label}</span>
                  </button>
                ) : (
                  <span
                    tabIndex={0}
                    className="block max-w-full cursor-default truncate"
                  >
                    <span data-label>{entry.label}</span>
                  </span>
                )}
              </TooltipTrigger>
              <TooltipContent
                side="right"
                colour={statusColour(entry.periodStatus)}
              >
                {status}
              </TooltipContent>
            </Tooltip>
            <span className="block text-xs text-muted-foreground">
              {entry.draft ? (
                <>
                  <span>{entry.draft.review}</span>
                  {entry.draft.inputs.map((input) => (
                    <span key={input} className="block">
                      {input}
                    </span>
                  ))}
                </>
              ) : (
                status
              )}
            </span>
            {entry.payRun && <PayRunLink scheduleId={entry.payRun} />}
          </div>
        </TableCell>
        <TableCell className="align-top">
          <Chain
            milestones={entry.milestones}
            cells={entry.cells}
            clashes={clashes}
          />
        </TableCell>
      </TableRow>
      {opened &&
        entry.versions.map((version) => {
          const versionPayOn = payOnOf(entry.milestones, version.cells);
          return (
            <TableRow
              key={version.number}
              data-version={version.number}
              className="bg-muted/30 text-sm hover:bg-muted/30"
            >
              <TableCell className="w-1 p-0" />
              <TableCell className="w-8 px-2" />
              <TableCell className="align-top whitespace-nowrap">
                {versionPayOn && dayLabel(versionPayOn)}
              </TableCell>
              <TableCell />
              <TableCell className="pl-6 align-top whitespace-normal">
                <div className="w-max max-w-56">
                  Version {version.number}{" "}
                  <span className="text-muted-foreground">{version.state}</span>
                  <span className="block text-xs text-muted-foreground">
                    {version.approved}
                  </span>
                  {version.payRun && <PayRunLink scheduleId={version.payRun} />}
                </div>
              </TableCell>
              <TableCell className="align-top">
                <Chain milestones={entry.milestones} cells={version.cells} />
              </TableCell>
            </TableRow>
          );
        })}
    </>
  );
}

/** A Live Schedule's Pay run, in Track, by the Schedule's id. */
function PayRunLink({ scheduleId }: { scheduleId: string }) {
  return (
    <ShellLink
      {...scheduledPayRunPage(scheduleId)}
      className="block text-xs underline"
    >
      Pay run
    </ShellLink>
  );
}

/** A Cycle's swatch and name, and its badge should it be Archived. */
function CycleTag({ cycle }: { cycle: TimelineCycle }) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        data-swatch
        className={cn(
          "inline-block size-2.5 shrink-0 rounded-full",
          cycle.swatch,
        )}
      />
      {cycle.name}
      {cycle.archived && <ArchivedBadge />}
    </span>
  );
}

/**
 * The Milestones with a date, in order, as `Name date` chips, those on a
 * day of `clashes` marked.
 */
function Chain({
  milestones,
  cells,
  clashes = new Set(),
}: {
  milestones: readonly TimelineMilestone[];
  cells: Record<string, TimelineCell> | undefined;
  clashes?: ReadonlySet<string>;
}) {
  const dated = milestones.flatMap((milestone) => {
    const cell = cells?.[milestone.name];
    return cell ? [{ milestone, cell }] : [];
  });
  return (
    <span data-milestones className="flex flex-wrap items-center gap-1 text-xs">
      {dated.map(({ milestone, cell }, index) => (
        <Fragment key={milestone.name}>
          {index > 0 && (
            <span aria-hidden className="text-muted-foreground">
              →
            </span>
          )}
          <Chip
            milestone={milestone}
            cell={cell}
            clash={clashes.has(cell.on)}
          />
        </Fragment>
      ))}
    </span>
  );
}

/**
 * A Milestone's chip, `Name date`, the Pay date's bold: where a Draft
 * changes it, `Live → Draft`, the Draft's in bold, and with a blue dot
 * where it moved. A tooltip on a changed or moved date gives the Live date
 * it replaces and where its gap alone put it, and why. Should it `clash`,
 * its day having dates from more than one Cycle, a warning marker says so.
 */
function Chip({
  milestone,
  cell,
  clash,
}: {
  milestone: TimelineMilestone;
  cell: TimelineCell;
  clash: boolean;
}) {
  const explained =
    cell.live !== undefined || cell.moved !== undefined || clash;
  const date = (
    <span tabIndex={explained ? 0 : undefined} className="cursor-default">
      {cell.live ? (
        <strong className="font-semibold">{cell.date}</strong>
      ) : (
        cell.date
      )}
      {cell.moved && (
        <span
          data-moved
          aria-hidden
          className="ml-1 inline-block size-1.5 rounded-full bg-sky-500 align-middle"
        />
      )}
      {clash && <ClashMark className="ml-1 inline-block align-[-2px]" />}
    </span>
  );
  return (
    <span
      data-milestone={milestone.name}
      data-pay-date={milestone.payDate || undefined}
      data-clash={clash || undefined}
      className={cn(
        "rounded border px-1.5 py-0.5 whitespace-nowrap",
        milestone.payDate && "bg-muted/50 font-semibold",
        clash && "border-amber-500",
      )}
    >
      {milestone.name}{" "}
      {cell.live && (
        <>
          <s className="text-muted-foreground">{cell.live}</s>
          {" → "}
        </>
      )}
      {explained ? (
        <Tooltip>
          <TooltipTrigger asChild>{date}</TooltipTrigger>
          <TooltipContent>
            <span className="flex flex-col gap-0.5">
              {cell.live && <span>Live: {cell.live}</span>}
              {cell.moved && <span>{cell.moved}</span>}
              {clash && <span>{clashInWords}</span>}
            </span>
          </TooltipContent>
        </Tooltip>
      ) : (
        date
      )}
    </span>
  );
}
