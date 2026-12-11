import { CheckIcon, TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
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
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  data,
  Form,
  Link,
  redirect,
  useLocation,
  useNavigation,
} from "react-router";

import { SchedulesMonth } from "../components/schedules-month";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { ApproveRefusal } from "../data/schedule-approval.server";
import { payDateMilestone } from "../lib/milestone-sets";
import {
  keepScheduleSearch,
  schedulePayGroupPageOf,
} from "../lib/schedule-search";
import { calendarSpan, type CalendarPeriod } from "../lib/schedules/calendar";
import { partsOf } from "../lib/schedules/days";
import {
  dayLabel,
  payPeriodLabel,
  payPeriodsFromTo,
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods";
import { movedInWords } from "../lib/schedules/moves";
import { replacementOf } from "../lib/schedules/replacement";
import type { MoveReason } from "../lib/schedules/schedule";
import {
  statusColour,
  statusInWords,
  type PeriodStatus,
} from "../lib/schedules/status";
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/schedules-pay-group-schedules";

/**
 * A date cell: its landed date, the Live one it replaces, if it does, and
 * where and why it moved, if it did.
 */
interface Cell {
  date: string;
  /** Its landed date, ISO, for the calendars. */
  on: string;
  live?: string;
  /** The Live date it replaces, ISO, for the calendars. */
  liveOn?: string;
  moved?: string;
}

/**
 * Each Milestone's cell, by name, from a Schedule's dates and why each
 * moved, as the Copy says now.
 */
const cellsOf = (
  dates: readonly { milestone: string; gapAlone: string; landed: string }[],
  moves: readonly MoveReason[][] = [],
) =>
  Object.fromEntries(
    dates.map(({ milestone, gapAlone, landed }, index): [string, Cell] => [
      milestone,
      {
        date: dayLabel(landed),
        on: landed,
        ...(gapAlone !== landed && {
          moved: movedInWords(gapAlone, moves[index] ?? []),
        }),
      },
    ]),
  );

/**
 * The Pay group's Pay periods, from the one containing today (UTC) to the
 * last starting by the end of next calendar year, each with its label,
 * its Draft, if it has one, reviewed against its Live Schedule (New, or
 * Replaces version n, with its changed dates and inputs), and its
 * versions, newest first; and its Milestone set's latest version's
 * Milestones, the grid's columns: the Pay date alone should it have no
 * set. Drafts are approved only while neither the Pay group nor its Legal
 * Entity is Archived. Not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const listed = await entities.listSchedules(payGroup.id);
  const schedules = new Map(listed.map((period) => [period.first, period]));
  const moves = await entities.explainMoves(
    listed.flatMap(({ draft, versions }) => [
      ...(draft ? [draft] : []),
      ...versions,
    ]),
  );
  const milestones = milestoneSet?.version.milestones ?? [payDateMilestone];
  const today = todayInUtc();
  const schedulable = schedulablePayPeriods(payGroup, today);
  // From the earliest period with a Schedule, should it be past.
  const span = calendarSpan([...schedules.keys()], today);
  const shownFrom = [
    listed[0]?.first ?? today,
    schedulable[0]!.first,
  ].sort()[0]!;
  const { parties, calendar } = (await entities.findScheduleCalendar(
    payGroup.id,
    { from: partsOf(span.from).year, to: partsOf(span.to).year },
  )) ?? { parties: [], calendar: { workingWeeks: [], countryYears: [] } };
  return {
    payGroupName: payGroup.name,
    today,
    span,
    parties,
    calendar,
    approves: !payGroup.archived && !legalEntity.archived,
    columns: milestones.map(({ name, side }) => ({
      name,
      payDate: side === "pay-date",
    })),
    periods: payPeriodsFromTo(
      payGroup,
      shownFrom,
      schedulable.at(-1)!.first,
    ).map((period) => {
      const label = payPeriodLabel(period, payGroup.frequency);
      const { draft, versions = [] } = schedules.get(period.first) ?? {};
      const live = versions[0]?.state === "live" ? versions[0] : undefined;
      const replacement = draft && live && replacementOf(live, draft);
      const shown = draft ?? live;
      const cells = shown && cellsOf(shown.dates, moves.get(shown.id));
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
        first: period.first,
        label,
        // Wholly past: its Drafts can no longer be approved.
        past: period.first < schedulable[0]!.first,
        status: draft ? "draft" : live ? "live" : "none",
        periodStatus,
        cells,
        draft: draft && {
          id: draft.id,
          outOfDate: draft.outOfDate,
          review: live ? `Replaces version ${live.number}` : "New",
          // What approving it would change, for the confirmation.
          changes: replacement && [
            ...replacement.dates.map(
              ({ milestone, live, draft }) =>
                `${milestone}: ${dayLabel(live)} → ${dayLabel(draft)}`,
            ),
            ...replacement.inputs,
          ],
          inputs: replacement?.inputs ?? [],
        },
        versions: versions.map((version) => ({
          number: version.number,
          state: version.state === "live" ? "Live" : "Superseded",
          approved: `Approved by ${version.approvedBy.name}, ${formatDate(version.approvedAt.toISOString().slice(0, 10))}`,
          cells: cellsOf(version.dates, moves.get(version.id)),
        })),
      };
    }),
  };
}

/** Why nothing was approved or discarded, as the page says it. */
const refusals: Record<Exclude<ApproveRefusal, "notFound">, string> = {
  changed:
    "Some of these drafts have changed since the page loaded. Reload to see them as they are now.",
  periodPast: "A chosen pay period is past now. Reload to see today’s.",
  payGroupArchived:
    "This pay group has been archived, so its schedules can’t be approved.",
  legalEntityArchived:
    "This pay group’s legal entity has been archived, so its schedules can’t be approved.",
};

/**
 * Approves (`intent=approve`) or discards (`intent=discard`) the chosen
 * Drafts (`draft`, one per Draft) together, then shows the page again,
 * keeping the list's search; if any refusal applies, does nothing and
 * says why. Approving with Out of date Drafts chosen names them, offering
 * to generate their range again.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const form = await request.formData();
  const entities = context.get(entitiesDataContext);
  const chosen = form.getAll("draft").map(String);
  const done =
    form.get("intent") === "discard"
      ? await entities.discardSchedules(params.payGroupId, chosen)
      : await entities.approveSchedules(params.payGroupId, chosen);
  if (done.ok) return redirect(schedulePayGroupPageOf(url, params.payGroupId));
  if (done.failure === "notFound") throw data(null, { status: 404 });
  if (done.failure !== "outOfDate") {
    return data({ refusal: refusals[done.failure] }, { status: 400 });
  }
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const labels = done.outOfDate.map((period) =>
    payPeriodLabel(period, found.payGroup.frequency),
  );
  const named = new Intl.ListFormat("en-GB").format(labels);
  return data(
    {
      refusal:
        labels.length === 1
          ? `${named} is out of date: generate it again to approve it.`
          : `${named} are out of date: generate them again to approve them.`,
      generateAgain: {
        from: done.outOfDate[0]!.first,
        to: done.outOfDate.at(-1)!.first,
      },
    },
    { status: 400 },
  );
}

/**
 * Says it approved the Drafts once it has, or that it couldn't, should
 * approving fail unexpectedly; a refusal shows on the page.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "payGroupName");
}

type Period = Route.ComponentProps["loaderData"]["periods"][number];

/** The status stripe's colour: amber for a Draft, grey for Live. */
const stripes: Record<string, string | undefined> = {
  draft: "bg-amber-500",
  live: "bg-slate-400",
};

/** A period's stripe colour: red for an Out of date Draft. */
const stripeOf = (period: Period) =>
  period.draft?.outOfDate ? "bg-red-600" : stripes[period.status];

/** A period with a Draft to choose. */
type Drafted = Period & { draft: NonNullable<Period["draft"]> };

/**
 * The Schedules tab: the approval bar, while there are Drafts to approve,
 * over a List | Month switch, the List first. Choosing a period in the
 * Month calendar opens the List on it.
 */
export default function SchedulesPayGroupSchedules({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { periods, approves } = loaderData;
  // Only a period not wholly past has a Draft to approve.
  const drafts = periods.flatMap((period) =>
    period.draft && !period.past ? [{ ...period, draft: period.draft }] : [],
  );
  const refusal =
    actionData && "refusal" in actionData ? actionData : undefined;
  // Every Draft chosen afresh whenever the Drafts change.
  return (
    <SchedulesTab
      key={drafts.map(({ draft }) => draft.id).join()}
      {...loaderData}
      drafts={approves ? drafts : []}
      refusal={refusal}
    />
  );
}

/** The Schedules tab's views. */
const views = ["List", "Month"] as const;

function SchedulesTab({
  columns,
  periods,
  drafts,
  payGroupName,
  refusal,
  parties,
  calendar,
  span,
  today,
}: Route.ComponentProps["loaderData"] & {
  drafts: Drafted[];
  refusal: Refused | undefined;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(drafts.map(({ draft }) => draft.id)),
  );
  const [view, setView] = useState<(typeof views)[number]>("List");
  // The period chosen in a calendar, opened in the List.
  const [focus, setFocus] = useState<string>();
  const choosable = new Set(drafts.map(({ draft }) => draft.id));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {drafts.length > 0 && (
          <ApprovalBar
            chosen={drafts.filter(({ draft }) => chosen.has(draft.id))}
            payGroupName={payGroupName}
          />
        )}
        <div
          role="group"
          aria-label="View"
          className="ml-auto flex rounded-md border p-0.5 text-sm"
        >
          {views.map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={view === each}
              onClick={() => setView(each)}
              className={cn(
                "cursor-pointer rounded px-3 py-1",
                view === each
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              {each}
            </button>
          ))}
        </div>
      </div>
      {refusal && <Refusal {...refusal} />}
      {view === "List" ? (
        <Grid
          key={focus}
          columns={columns}
          periods={periods}
          choosable={choosable}
          chosen={chosen}
          onChosen={setChosen}
          focus={focus}
        />
      ) : (
        <SchedulesMonth
          parties={parties}
          calendar={calendar}
          periods={calendarPeriodsOf(
            periods,
            columns,
            (id) => choosable.has(id) && !chosen.has(id),
          )}
          span={span}
          today={today}
          onPeriod={(first) => {
            setFocus(first);
            setView("List");
          }}
        />
      )}
    </div>
  );
}

/**
 * The periods with a Schedule as the calendars show them, each Milestone
 * in the columns' order, a Draft `unchosen` should it be.
 */
function calendarPeriodsOf(
  periods: readonly Period[],
  columns: readonly { name: string; payDate: boolean }[],
  unchosen: (draftId: string) => boolean,
): CalendarPeriod[] {
  return periods.flatMap((period) => {
    const { cells } = period;
    if (!cells) return [];
    return [
      {
        first: period.first,
        label: period.label,
        status: period.periodStatus,
        unchosen: period.draft !== undefined && unchosen(period.draft.id),
        dates: columns.flatMap(({ name, payDate }) => {
          const cell = cells[name];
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
        }),
      },
    ];
  });
}

/**
 * The List: one row per Pay period, by its label, and a column per
 * Milestone of the version, the Pay date's shaded. A period with a Draft
 * shows its dates, with an amber status stripe, a checkbox (should it be
 * `choosable`), and its review: New, or Replaces version n, with each
 * changed date as `Live → Draft` and each changed input named. One with
 * only a Live Schedule shows its dates, with a grey stripe; one with no
 * Schedule is greyed, its dates blank. Choosing a period that has a Live
 * Schedule opens its versions beneath it. The period `focus`, should
 * there be one, is scrolled to and ringed, its versions open.
 */
function Grid({
  columns,
  periods,
  choosable,
  chosen,
  onChosen,
  focus,
}: {
  columns: { name: string; payDate: boolean }[];
  periods: Period[];
  choosable: ReadonlySet<string>;
  chosen: ReadonlySet<string>;
  onChosen: (chosen: ReadonlySet<string>) => void;
  focus: string | undefined;
}) {
  const [open, setOpen] = useState(focus);
  const focused = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    focused.current?.scrollIntoView({ block: "center" });
  }, []);

  function choose(id: string, on: boolean) {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    onChosen(next);
  }

  return (
    <div className="flex flex-col gap-3">
      <TooltipProvider>
        <Table aria-label="Schedules" className="rounded-md border">
          <TableHeader>
            <TableRow>
              <TableHead className="w-1 p-0">
                <span className="sr-only">Status</span>
              </TableHead>
              <TableHead className="w-8 px-2">
                <span className="sr-only">Chosen</span>
              </TableHead>
              <TableHead>Pay period</TableHead>
              {columns.map((column) => (
                <TableHead
                  key={column.name}
                  data-pay-date={column.payDate || undefined}
                  className={cn(column.payDate && "bg-muted/50")}
                >
                  {column.name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {periods.map((period) => {
              const status = statusInWords(period.periodStatus);
              const opens = period.versions.length > 0;
              const opened = opens && open === period.first;
              return (
                <Fragment key={period.first}>
                  <TableRow
                    ref={focus === period.first ? focused : undefined}
                    data-status={period.status}
                    data-out-of-date={period.draft?.outOfDate || undefined}
                    data-focused={focus === period.first || undefined}
                    className={cn(
                      period.status === "none" &&
                        "bg-muted/40 text-muted-foreground",
                      opened && "bg-muted",
                      focus === period.first &&
                        "ring-2 ring-sky-400 ring-inset",
                    )}
                  >
                    <TableCell className={cn("w-1 p-0", stripeOf(period))}>
                      <span className="sr-only">{status}</span>
                    </TableCell>
                    <TableCell className="w-8 px-2">
                      {period.draft && choosable.has(period.draft.id) && (
                        <Checkbox
                          aria-label={`Choose ${period.label}`}
                          checked={chosen.has(period.draft.id)}
                          onCheckedChange={(on) =>
                            choose(period.draft!.id, on === true)
                          }
                        />
                      )}
                    </TableCell>
                    <TableCell
                      data-pay-period
                      className="align-top font-medium whitespace-nowrap"
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          {opens ? (
                            <button
                              type="button"
                              aria-expanded={opened}
                              onClick={() =>
                                setOpen(opened ? undefined : period.first)
                              }
                              className="cursor-pointer text-left hover:underline"
                            >
                              {period.label}
                            </button>
                          ) : (
                            <span tabIndex={0} className="cursor-default">
                              {period.label}
                            </span>
                          )}
                        </TooltipTrigger>
                        <TooltipContent
                          side="right"
                          colour={statusColour(period.periodStatus)}
                        >
                          {status}
                        </TooltipContent>
                      </Tooltip>
                      {period.draft && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          <span>{period.draft.review}</span>
                          {period.draft.inputs.map((input) => (
                            <span key={input} className="block">
                              {input}
                            </span>
                          ))}
                        </span>
                      )}
                    </TableCell>
                    {columns.map((column) => (
                      <DateCell
                        key={column.name}
                        cell={period.cells?.[column.name]}
                        payDate={column.payDate}
                      />
                    ))}
                  </TableRow>
                  {opened &&
                    period.versions.map((version) => (
                      <TableRow
                        key={version.number}
                        data-version={version.number}
                        className="bg-muted/30 text-sm hover:bg-muted/30"
                      >
                        <TableCell className="w-1 p-0" />
                        <TableCell className="w-8 px-2" />
                        <TableCell className="pl-6 whitespace-nowrap">
                          Version {version.number}{" "}
                          <span className="text-muted-foreground">
                            {version.state}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {version.approved}
                          </span>
                        </TableCell>
                        {columns.map((column) => (
                          <DateCell
                            key={column.name}
                            cell={version.cells[column.name]}
                            payDate={column.payDate}
                          />
                        ))}
                      </TableRow>
                    ))}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </TooltipProvider>
    </div>
  );
}

/**
 * A Milestone's date, as `Live → Draft` where a Draft changes it, the
 * Draft's in bold, and with a blue dot where it moved. A tooltip on a
 * changed or moved date gives the Live date it replaces and where its gap
 * alone put it, and why.
 */
function DateCell({
  cell,
  payDate,
}: {
  cell: Cell | undefined;
  payDate: boolean;
}) {
  const explained = cell?.live !== undefined || cell?.moved !== undefined;
  const date = (
    <span tabIndex={explained ? 0 : undefined} className="cursor-default">
      {cell?.live ? (
        <strong className="font-semibold">{cell.date}</strong>
      ) : (
        cell?.date
      )}
      {cell?.moved && (
        <span
          data-moved
          aria-hidden
          className="ml-1 inline-block size-1.5 rounded-full bg-sky-500 align-middle"
        />
      )}
    </span>
  );
  return (
    <TableCell
      className={cn("align-top whitespace-nowrap", payDate && "bg-muted/50")}
    >
      {cell?.live && (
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
            </span>
          </TooltipContent>
        </Tooltip>
      ) : (
        date
      )}
    </TableCell>
  );
}

/**
 * Approve n: x new, y replace Live, for the chosen Drafts: it asks to
 * confirm in a dialog listing the replacing ones with what they change,
 * then posts each chosen Draft's id as `draft`.
 */
function ApprovalBar({
  chosen,
  payGroupName,
}: {
  chosen: (Period & { draft: NonNullable<Period["draft"]> })[];
  payGroupName: string;
}) {
  const [open, setOpen] = useState(false);
  const approving = useNavigation().state === "submitting";
  const replacing = chosen.filter(({ draft }) => draft.changes);
  const summary = `Approve ${chosen.length}: ${chosen.length - replacing.length} new, ${replacing.length} replace Live`;
  return (
    <div className="flex items-center gap-3">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" disabled={chosen.length === 0 || approving}>
            <CheckIcon aria-hidden className="size-4" />
            {summary}
          </Button>
        </DialogTrigger>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{summary}</DialogTitle>
            <DialogDescription>
              {replacing.length === 0
                ? "Each becomes Live, version 1."
                : "Each becomes Live. These replace their Live schedules:"}
            </DialogDescription>
          </DialogHeader>
          {replacing.length > 0 && (
            <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto text-sm">
              {replacing.map(({ first, label, draft }) => (
                <li key={first}>
                  <span className="font-medium">
                    {label} {draft.review.toLowerCase()}
                  </span>
                  <ul className="text-muted-foreground">
                    {draft.changes!.map((change) => (
                      <li key={change}>{change}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <Form method="post" onSubmit={() => setOpen(false)}>
            <input type="hidden" name="payGroupName" value={payGroupName} />
            {chosen.map(({ draft }) => (
              <input
                key={draft.id}
                type="hidden"
                name="draft"
                value={draft.id}
              />
            ))}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" name="intent" value="approve">
                Approve
              </Button>
            </DialogFooter>
          </Form>
        </DialogContent>
      </Dialog>
      <DiscardButton
        chosen={chosen}
        payGroupName={payGroupName}
        busy={approving}
      />
    </div>
  );
}

/**
 * Discard n, for the chosen Drafts: it asks to confirm, then posts each
 * chosen Draft's id as `draft`, with `intent=discard`.
 */
function DiscardButton({
  chosen,
  payGroupName,
  busy,
}: {
  chosen: { draft: { id: string } }[];
  payGroupName: string;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const count = chosen.length;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={count === 0 || busy}>
          <TrashIcon aria-hidden className="size-4" />
          Discard {count}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            Discard {count} {count === 1 ? "draft" : "drafts"}?
          </DialogTitle>
          <DialogDescription>
            Their periods keep any Live schedules. Generate again to draft them
            anew.
          </DialogDescription>
        </DialogHeader>
        <Form method="post" onSubmit={() => setOpen(false)}>
          <input type="hidden" name="payGroupName" value={payGroupName} />
          {chosen.map(({ draft }) => (
            <input key={draft.id} type="hidden" name="draft" value={draft.id} />
          ))}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              name="intent"
              value="discard"
              variant="destructive"
            >
              Discard
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Why nothing was approved or discarded, and the range of periods to
 * generate again, should it be Out of date Drafts.
 */
interface Refused {
  refusal: string;
  generateAgain?: { from: string; to: string };
}

/**
 * Why nothing was approved or discarded, with Reload, or, for Out of date
 * Drafts, Generate again, opening the form on their range.
 */
function Refusal({ refusal, generateAgain }: Refused) {
  const { pathname, search } = useLocation();
  const again = new URLSearchParams(keepScheduleSearch(search));
  if (generateAgain) {
    again.set("from", generateAgain.from);
    again.set("to", generateAgain.to);
  }
  return (
    <p
      role="alert"
      className="flex items-center gap-3 text-sm font-medium text-destructive"
    >
      {refusal}
      <Button size="xs" variant="outline" asChild>
        {generateAgain ? (
          <Link to={{ pathname: `${pathname}/generate`, search: `?${again}` }}>
            Generate again
          </Link>
        ) : (
          <Link to={{ pathname, search }} replace>
            Reload
          </Link>
        )}
      </Button>
    </p>
  );
}
