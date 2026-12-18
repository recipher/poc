import { Button } from "@poc/ui/components/button";
import { Switch } from "@poc/ui/components/switch";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { data, Link, redirect, useLocation } from "react-router";

import {
  isAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { requirePayGroupView } from "../lib/legal-entity-access.server";
import { SchedulesApprovalBar } from "../components/schedules-approval-bar";
import { SchedulesMonth } from "../components/schedules-month";
import {
  SchedulesTimeline,
  type TimelineCell,
  type TimelineCycle,
  type TimelineEntry,
} from "../components/schedules-timeline";
import { SchedulesYear } from "../components/schedules-year";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { ApproveRefusal } from "../data/schedule-approval.server";
import { payDateMilestone } from "../lib/milestone-sets";
import {
  keepScheduleSearch,
  schedulePayGroupPageOf,
} from "../lib/schedule-search";
import { calendarSpan, type CalendarPeriod } from "../lib/schedules/calendar";
import { cycleSwatchesOf } from "../lib/schedules/cycle-colours";
import { partsOf } from "../lib/schedules/days";
import {
  dayLabel,
  payPeriodLabel,
  payPeriodsFromTo,
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods";
import { movedInWords } from "../lib/schedules/moves";
import { draftReviewOf, replacementOf } from "../lib/schedules/replacement";
import type { MoveReason } from "../lib/schedules/schedule";
import type { PeriodStatus } from "../lib/schedules/status";
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/schedules-pay-group-schedules";

/**
 * Each Milestone's cell, by name, from a Schedule's dates and why each
 * moved, as the Copy says now.
 */
const cellsOf = (
  dates: readonly { milestone: string; gapAlone: string; landed: string }[],
  moves: readonly MoveReason[][] = [],
) =>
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

/**
 * The Pay group's Pay periods, from the one containing today (UTC) to the
 * last starting by the end of next calendar year, each with its label,
 * its Draft, if it has one, reviewed against its Live Schedule (New, or
 * Replaces version n, with its changed dates and inputs), and its
 * versions, newest first; and its Milestone set's latest version's
 * Milestones, the grid's columns: the Pay date alone should it have no
 * set. Drafts are approved only while neither the Pay group nor its Legal
 * Entity is Archived. Its Employer of record's Accounts see none of its
 * Drafts. Not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const { employerOfRecord } = await requirePayGroupView(context, {
    payGroupId: payGroup.id,
    accountId: legalEntity.accountId,
  });
  // An Employer of record's Drafts are its own: its EOR workers' Accounts
  // see only the periods it has approved (ADR 0064).
  const listed = (await entities.listSchedules(payGroup.id)).flatMap(
    (period) =>
      !employerOfRecord
        ? [period]
        : period.versions.length > 0
          ? [{ ...period, draft: undefined }]
          : [],
  );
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
  // The Pay group's Regular cycle.
  const regular: TimelineCycle = {
    id: "regular",
    name: "Regular",
    swatch: cycleSwatchesOf([
      { id: "regular", kind: "regular", createdAt: "" },
    ]).get("regular")!,
  };
  return {
    payGroupName: payGroup.name,
    cycle: regular,
    today,
    span,
    parties,
    calendar,
    // Only an Administrator approves, and not while it or its Legal
    // Entity is Archived.
    approves:
      !payGroup.archived &&
      !legalEntity.archived &&
      (await isAdministrator(context)),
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
        last: period.last,
        label,
        // Wholly past: its Drafts can no longer be approved.
        past: period.first < schedulable[0]!.first,
        status: (draft
          ? "draft"
          : live
            ? "live"
            : "none") as TimelineEntry["status"],
        periodStatus,
        cells,
        draft: draft && {
          ...draftReviewOf(draft, live),
          outOfDate: draft.outOfDate,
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
  await requireAdministratorToWrite(context);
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

/** A period with a Draft to choose. */
type Drafted = Period & { draft: NonNullable<Period["draft"]> };

/**
 * The Schedules tab: the Cycles strip, then the approval bar, while there
 * are Drafts to approve, over a List | Month | Year switch, the List (the
 * one timeline) first, with its Periods without a schedule toggle, off at
 * first. Choosing a period in either calendar opens the List on it.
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
  // Kept as the Drafts change.
  const [withoutSchedules, setWithoutSchedules] = useState(false);
  // Every Draft chosen afresh whenever the Drafts change.
  return (
    <SchedulesTab
      key={drafts.map(({ draft }) => draft.id).join()}
      {...loaderData}
      drafts={approves ? drafts : []}
      refusal={refusal}
      withoutSchedules={withoutSchedules}
      onWithoutSchedules={setWithoutSchedules}
    />
  );
}

/** The Schedules tab's views. */
const views = ["List", "Month", "Year"] as const;

function SchedulesTab({
  cycle,
  columns,
  periods,
  drafts,
  payGroupName,
  refusal,
  parties,
  calendar,
  span,
  today,
  withoutSchedules,
  onWithoutSchedules,
}: Route.ComponentProps["loaderData"] & {
  drafts: Drafted[];
  refusal: Refused | undefined;
  /** Whether the List shows the periods without a schedule. */
  withoutSchedules: boolean;
  onWithoutSchedules: (on: boolean) => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(drafts.map(({ draft }) => draft.id)),
  );
  const [view, setView] = useState<(typeof views)[number]>("List");
  // The period chosen in a calendar, opened in the List.
  const [focus, setFocus] = useState<string>();
  const choosable = new Set(drafts.map(({ draft }) => draft.id));
  const CalendarView = view === "Year" ? SchedulesYear : SchedulesMonth;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs font-medium text-muted-foreground uppercase">
          Cycles
        </span>
        <ul aria-label="Cycles" className="flex flex-wrap gap-2">
          <li className="flex items-center gap-1.5 rounded-full border px-2.5 py-0.5">
            <span
              aria-hidden
              className={cn(
                "inline-block size-2.5 shrink-0 rounded-full",
                cycle.swatch,
              )}
            />
            {cycle.name}
          </li>
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {drafts.length > 0 && (
          <SchedulesApprovalBar
            chosen={drafts.filter(({ draft }) => chosen.has(draft.id))}
            payGroupName={payGroupName}
          />
        )}
        {view === "List" && (
          <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={withoutSchedules}
              onCheckedChange={onWithoutSchedules}
            />
            Periods without a schedule
          </label>
        )}
        <div
          role="group"
          aria-label="View"
          className={cn(
            "flex rounded-md border p-0.5 text-sm",
            view !== "List" && "ml-auto",
          )}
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
        <SchedulesTimeline
          key={focus}
          entries={periods.map((period) => ({
            ...period,
            key: period.first,
            cycle,
            milestones: columns,
          }))}
          // A period focused from a calendar shows, Schedule or not.
          withoutSchedules={
            withoutSchedules ||
            periods.some(
              (period) => period.first === focus && period.status === "none",
            )
          }
          choosable={choosable}
          chosen={chosen}
          onChosen={setChosen}
          focus={focus}
        />
      ) : (
        <CalendarView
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
 * The periods as the calendars show them, each Milestone of a Schedule
 * in the columns' order (none without one), a Draft `unchosen` should it
 * be.
 */
function calendarPeriodsOf(
  periods: readonly Period[],
  columns: readonly { name: string; payDate: boolean }[],
  unchosen: (draftId: string) => boolean,
): CalendarPeriod[] {
  return periods.map((period) => ({
    first: period.first,
    label: period.label,
    status: period.periodStatus,
    unchosen: period.draft !== undefined && unchosen(period.draft.id),
    dates: columns.flatMap(({ name, payDate }) => {
      const cell = period.cells?.[name];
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
  }));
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
