import { Moment } from "@poc/ui/components/moment";
import { scheduledPayRunPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Badge } from "@poc/ui/components/badge";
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
import { formatMonth } from "@poc/ui/lib/date";
import type { Tone } from "@poc/ui/lib/tone";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useEffect, useRef, useState, type Ref } from "react";

import { clashInWords } from "../lib/schedules/clashes";
import { dayLabel } from "../lib/schedules/pay-periods";
import { ClashMark, CycleSwatch, MovedMark } from "./schedules-calendar";
import {
  statusTone,
  statusInWords,
  type PeriodStatus,
} from "../lib/schedules/status";

export interface TimelineCell {
  date: string;
  on: string;
  live?: string;
  liveOn?: string;
  moved?: string;
}

export interface TimelineCycle {
  id: string;
  name: string;
  swatch: string;
  archived?: boolean;
}

export interface TimelineMilestone {
  name: string;
  payDate: boolean;
}

export interface TimelineEntry {
  key: string;
  cycle: TimelineCycle;
  label: string;
  last: string;
  status: "draft" | "live" | "none";
  /**
   * Shown with no Schedule too, as an Off-cycle's one row is: Periods
   * without a schedule is for a Cycle's periods, and an Off-cycle saved
   * with no Draft is still to be generated again.
   */
  alwaysShown?: boolean;
  periodStatus: PeriodStatus;
  milestones: readonly TimelineMilestone[];
  cells?: Record<string, TimelineCell> | undefined;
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
    payRun?: string | undefined;
    state: string;
    /** Left out for a Payroll provider's members. */
    approvedBy: string | undefined;
    approvedAt: Date;
    cells: Record<string, TimelineCell>;
  }[];
}

const payOnOf = (
  milestones: readonly TimelineMilestone[],
  cells: Record<string, TimelineCell> | undefined,
) => {
  const payDate = milestones.find(({ payDate }) => payDate);
  return payDate && cells?.[payDate.name]?.on;
};

const placeOf = (entry: TimelineEntry) =>
  payOnOf(entry.milestones, entry.cells) ?? entry.last;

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
            <TableHead className="w-8 px-2">
              {choosable.size > 0 ? (
                <Checkbox
                  aria-label="Choose all"
                  checked={
                    allChosen ? true : noneChosen ? false : "indeterminate"
                  }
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
                  colSpan={5}
                  className="py-1 text-xs font-semibold text-muted-foreground uppercase"
                >
                  {formatMonth(month)}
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
          focused && "ring-2 ring-ring ring-inset",
        )}
      >
        <TableCell className="relative w-8 px-2 align-top">
          {entry.periodStatus.kind !== "none" && (
            <StatusStripe tone={statusTone(entry.periodStatus)} />
          )}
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
                tone={statusTone(entry.periodStatus)}
              >
                {status}
              </TooltipContent>
            </Tooltip>
            <Badge tone={statusTone(entry.periodStatus)} className="mt-1">
              {status}
            </Badge>
            {entry.draft?.inputs.map((input) => (
              <span
                key={input}
                className="mt-1 block text-xs text-muted-foreground"
              >
                {input}
              </span>
            ))}
            {entry.payRun && <PayRunLink scheduleId={entry.payRun} />}
          </div>
        </TableCell>
        <TableCell className="align-top">
          <Dates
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
                    Approved{" "}
                    {version.approvedBy && `by ${version.approvedBy}, `}
                    <Moment at={version.approvedAt} show="day" />
                  </span>
                  {version.payRun && <PayRunLink scheduleId={version.payRun} />}
                </div>
              </TableCell>
              <TableCell className="align-top">
                <Dates milestones={entry.milestones} cells={version.cells} />
              </TableCell>
            </TableRow>
          );
        })}
    </>
  );
}

function PayRunLink({ scheduleId }: { scheduleId: string }) {
  return (
    <ShellLink
      {...scheduledPayRunPage(scheduleId)}
      className="mt-1 block text-xs underline"
    >
      Pay run
    </ShellLink>
  );
}

const stripes: Record<Tone, string> = {
  neutral: "bg-neutral-mark",
  progress: "bg-progress-mark",
  success: "bg-success-mark",
  warning: "bg-warning-mark",
  critical: "bg-critical-mark",
};

/** A row's left edge, so a long list can be read by status. Its badge says it in words. */
function StatusStripe({ tone }: { tone: Tone }) {
  return (
    <span
      aria-hidden
      data-stripe={tone}
      className={cn("absolute inset-y-0 left-0 w-1", stripes[tone])}
    />
  );
}

function CycleTag({ cycle }: { cycle: TimelineCycle }) {
  return (
    <span className="flex items-center gap-2">
      <CycleSwatch cycle={cycle} />
      {cycle.name}
      {cycle.archived && <ArchivedBadge />}
    </span>
  );
}

function Dates({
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
    <span
      data-milestones
      className="flex flex-wrap items-center gap-1.5 text-xs"
    >
      {dated.map(({ milestone, cell }) => (
        <Chip
          key={milestone.name}
          milestone={milestone}
          cell={cell}
          clash={clashes.has(cell.on)}
        />
      ))}
    </span>
  );
}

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
      {cell.moved && <MovedMark className="ml-1 inline-block align-[-2px]" />}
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
        clash && "border-warning-mark",
      )}
    >
      {milestone.name}{" "}
      {cell.live && (
        <>
          <s className="font-normal text-muted-foreground">{cell.live}</s>{" "}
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
