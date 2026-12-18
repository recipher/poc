import { Cog6ToothIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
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
import {
  regularCycleOf,
  supplementaryCycleIdOf,
  supplementaryCycleKeyOf,
} from "../lib/schedules/schedule-keys";
import {
  supplementaryCycleAnchor,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";
import {
  payDateStructureInWords,
  type PayDateStructure,
  type PayFrequency,
} from "../lib/pay-groups";
import { partsOf } from "../lib/schedules/days";
import {
  dayLabel,
  payPeriodLabel,
  payPeriodsFromTo,
  schedulablePayPeriods,
  todayInUtc,
  type PayPeriod,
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

/** The Regular cycle's chip id. */
const regularChip = "regular";

/**
 * A Cycle as the Schedules tab shows it: its chip's id (`regular` for the
 * Regular cycle), name and swatch, and, for a Supplementary cycle, its
 * read-only panel: its pattern in words, its Milestone set, and where it's
 * managed, on its Legal Entity's Supplementary cycles tab.
 */
interface ShownCycle extends TimelineCycle {
  panel?: { pattern: string; milestoneSet: string; manage: string };
}

/**
 * The Pay group's Cycles, its Regular cycle first, then its Supplementary
 * cycles, as added, Archived ones marked so, each with its Pay periods
 * (only those with a Schedule, for an Archived one), from the one
 * containing today (UTC), or its earliest Schedule's, should that be
 * past, to the last starting by the end of next calendar year, by its own
 * Pay frequency; each period with its label, its Draft, if it has one,
 * reviewed against its Live Schedule (New, or Replaces version n, with its
 * changed dates and inputs), and its versions, newest first; and each
 * Cycle's Milestone set's latest version's Milestones, the Pay date alone
 * should it have no set. Drafts, of every Cycle, are approved only while
 * neither the Pay group nor its Legal Entity is Archived.
 * Its Employer of record's Accounts see none of its Drafts. Not found for
 * an unknown or malformed id.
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
  const today = todayInUtc();
  const supplementary = await entities.listPayGroupCycles(payGroup.id);
  const swatches = cycleSwatchesOf([
    { id: regularChip, kind: "regular", createdAt: "" },
    ...supplementary.map(({ id, createdAt }) => ({
      id,
      kind: "supplementary" as const,
      createdAt,
    })),
  ]);
  const cycles = await Promise.all([
    {
      key: regularCycleOf(payGroup.id),
      shown: {
        id: regularChip,
        name: "Regular",
        swatch: swatches.get(regularChip)!,
        archived: false,
      } satisfies ShownCycle,
      structure: payGroup as PayDateStructure,
      milestones: milestoneSet?.version.milestones,
    },
    ...supplementary.map(async (cycle) => {
      const set =
        cycle.milestoneSet &&
        (await entities.findMilestoneSet(cycle.milestoneSet.id));
      return {
        key: supplementaryCycleKeyOf(payGroup.id, cycle.id),
        shown: {
          id: cycle.id,
          name: cycle.name,
          swatch: swatches.get(cycle.id)!,
          archived: cycle.archived,
          panel: {
            pattern: payDateStructureInWords(cycle),
            milestoneSet: cycle.milestoneSet?.name ?? "None",
            manage: `${supplementaryCyclesTabOf(legalEntity.id)}#${supplementaryCycleAnchor(cycle.id)}`,
          },
        } satisfies ShownCycle,
        structure: cycle as PayDateStructure,
        milestones: set?.version.milestones,
      };
    }),
  ]);
  const listedOf = await Promise.all(
    cycles.map(async ({ key }) =>
      // An Employer of record's Drafts are its own: its EOR workers'
      // Accounts see only the periods it has approved (ADR 0064).
      (await entities.listCycleSchedules(key)).flatMap((period) =>
        !employerOfRecord
          ? [period]
          : period.versions.length > 0
            ? [{ ...period, draft: undefined }]
            : [],
      ),
    ),
  );
  const moves = await entities.explainMoves(
    listedOf
      .flat()
      .flatMap(({ draft, versions }) => [
        ...(draft ? [draft] : []),
        ...versions,
      ]),
  );
  // From the earliest period with a Schedule, should it be past.
  const span = calendarSpan(
    listedOf.flat().map(({ first }) => first),
    today,
  );
  const { parties, calendar } = (await entities.findScheduleCalendar(
    payGroup.id,
    { from: partsOf(span.from).year, to: partsOf(span.to).year },
  )) ?? { parties: [], calendar: { workingWeeks: [], countryYears: [] } };
  const shownCycles = cycles.map(({ shown, structure, milestones }, index) => {
    const listed = listedOf[index]!;
    const schedules = new Map(listed.map((period) => [period.first, period]));
    const schedulable = schedulablePayPeriods(structure, today);
    const shownFrom = [
      listed[0]?.first ?? today,
      schedulable[0]!.first,
    ].sort()[0]!;
    return {
      cycle: shown,
      columns: (milestones ?? [payDateMilestone]).map(({ name, side }) => ({
        name,
        payDate: side === "pay-date",
      })),
      periods: payPeriodsFromTo(structure, shownFrom, schedulable.at(-1)!.first)
        // Nothing more is made for an Archived cycle: only its Schedules show.
        .filter((period) => !shown.archived || schedules.has(period.first))
        .map((period) => {
          const label = payPeriodLabel(period, structure.frequency);
          const { draft, versions = [] } = schedules.get(period.first) ?? {};
          const live = versions[0]?.state === "live" ? versions[0] : undefined;
          const replacement = draft && live && replacementOf(live, draft);
          const shownSchedule = draft ?? live;
          const cells =
            shownSchedule &&
            cellsOf(shownSchedule.dates, moves.get(shownSchedule.id));
          for (const changed of replacement?.dates ?? []) {
            cells![changed.milestone]!.live = dayLabel(changed.live);
            cells![changed.milestone]!.liveOn = changed.live;
          }
          // What its status tooltip says.
          const periodStatus: PeriodStatus = draft
            ? {
                kind: "draft",
                replaces: live?.number,
                outOfDate: draft.outOfDate,
              }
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
  });
  const [regular] = shownCycles;
  return {
    payGroupName: payGroup.name,
    cycles: shownCycles.map(({ cycle }) => cycle),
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
    // The Regular cycle's, which the calendars show.
    columns: regular!.columns,
    periods: regular!.periods,
    // Every Cycle's periods, as the timeline shows them, each by its key.
    entries: shownCycles.flatMap(({ cycle, columns, periods }) =>
      periods.map((period) => ({
        ...period,
        key: entryKeyOf(cycle.id, period.first),
        cycle,
        milestones: columns,
      })),
    ),
  };
}

/** A period's key on the timeline: its Cycle's chip id and its first day. */
const entryKeyOf = (cycleId: string, first: string) => `${cycleId}/${first}`;

/** Why nothing was approved or discarded, as the page says it. */
const refusals: Record<Exclude<ApproveRefusal, "notFound">, string> = {
  changed:
    "Some of these drafts have changed since the page loaded. Reload to see them as they are now.",
  periodPast: "A chosen pay period is past now. Reload to see today’s.",
  supplementaryCycleArchived:
    "A chosen draft’s supplementary cycle has been archived, so its schedules can’t be approved. Reload to see them as they are now.",
  payGroupArchived:
    "This pay group has been archived, so its schedules can’t be approved.",
  legalEntityArchived:
    "This pay group’s legal entity has been archived, so its schedules can’t be approved.",
};

/**
 * Approves (`intent=approve`) or discards (`intent=discard`) the chosen
 * Drafts (`draft`, one per Draft) together, then shows the page again,
 * keeping the list's search; if any refusal applies, does nothing and
 * says why. Approving with Out of date Drafts chosen names them, each but
 * the Regular cycle's by its Cycle, offering to generate each affected
 * Cycle's range again.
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
  const supplementary = await entities.listPayGroupCycles(params.payGroupId);
  // Each affected Cycle, in the refusal's order, with its periods.
  const affected: {
    cycle: { id: string; name: string; frequency: PayFrequency };
    periods: PayPeriod[];
  }[] = [];
  for (const { cycle, ...period } of done.outOfDate) {
    const id = supplementaryCycleIdOf(cycle);
    const shown =
      id === null
        ? { id: "", name: "Regular", frequency: found.payGroup.frequency }
        : supplementary.find((each) => each.id === id)!;
    const last = affected.at(-1);
    if (last?.cycle.id === shown.id) last.periods.push(period);
    else affected.push({ cycle: shown, periods: [period] });
  }
  const labels = affected.flatMap(({ cycle, periods }) =>
    periods.map((period) => {
      const label = payPeriodLabel(period, cycle.frequency);
      return cycle.id ? `${cycle.name} ${label}` : label;
    }),
  );
  const named = new Intl.ListFormat("en-GB").format(labels);
  return data(
    {
      refusal:
        labels.length === 1
          ? `${named} is out of date: generate it again to approve it.`
          : `${named} are out of date: generate them again to approve them.`,
      generateAgain: affected.map(({ cycle, periods }) => ({
        cycle: cycle.id,
        name: cycle.name,
        from: periods[0]!.first,
        to: periods.at(-1)!.first,
      })),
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

type Entry = Route.ComponentProps["loaderData"]["entries"][number];

/** A period with a Draft to choose, of any Cycle, its label naming its Cycle. */
type Drafted = Entry & { draft: NonNullable<Entry["draft"]> };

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
  const { entries, approves } = loaderData;
  // Kept as the Drafts change, as is Periods without a schedule.
  const [archived, setArchived] = useState(false);
  // Only a period not wholly past has a Draft to approve, of any Cycle,
  // each named by its Cycle but the Regular cycle's.
  const drafts = entries.flatMap((entry) =>
    entry.draft && !entry.past
      ? [
          {
            ...entry,
            label:
              entry.cycle.id === regularChip
                ? entry.label
                : `${entry.cycle.name} ${entry.label}`,
            draft: entry.draft,
          },
        ]
      : [],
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
      cycles={loaderData.cycles.filter((cycle) => archived || !cycle.archived)}
      entries={loaderData.entries.filter(
        ({ cycle }) => archived || !cycle.archived,
      )}
      archived={archived}
      onArchived={setArchived}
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
  cycles,
  entries,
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
  archived,
  onArchived,
}: Route.ComponentProps["loaderData"] & {
  drafts: Drafted[];
  refusal: Refused | undefined;
  /** Whether the List shows the periods without a schedule. */
  withoutSchedules: boolean;
  onWithoutSchedules: (on: boolean) => void;
  /** Whether Archived Supplementary cycles and their Schedules show. */
  archived: boolean;
  onArchived: (on: boolean) => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(drafts.map(({ draft }) => draft.id)),
  );
  const [view, setView] = useState<(typeof views)[number]>("List");
  // The period chosen in a calendar, opened in the List, by its key.
  const [focus, setFocus] = useState<string>();
  // The Cycles whose Schedules the List leaves out, by chip id.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const shown = entries.filter(({ cycle }) => !hidden.has(cycle.id));
  const choosable = new Set(drafts.map(({ draft }) => draft.id));
  const CalendarView = view === "Year" ? SchedulesYear : SchedulesMonth;

  return (
    <div className="flex flex-col gap-3">
      <CyclesStrip
        cycles={cycles}
        hidden={hidden}
        onHidden={setHidden}
        archived={archived}
        onArchived={onArchived}
      />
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
          entries={shown}
          // A period focused from a calendar shows, Schedule or not.
          withoutSchedules={
            withoutSchedules ||
            shown.some(
              (entry) => entry.key === focus && entry.status === "none",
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
            // The calendars show the Regular cycle's periods.
            setFocus(entryKeyOf(regularChip, first));
            setHidden(new Set());
            setView("List");
          }}
        />
      )}
    </div>
  );
}

/**
 * The Cycles strip: a chip for each Cycle, in its swatch, that shows or
 * hides its Schedules on the List, and, for a Supplementary cycle, a
 * settings button opening its panel: its pattern and Milestone set,
 * read-only, and a link to it on its Legal Entity's Supplementary cycles
 * tab, where it's managed; an Archived one's marked so. Then Show
 * archived, which shows the Archived ones.
 */
function CyclesStrip({
  cycles,
  hidden,
  onHidden,
  archived,
  onArchived,
}: {
  cycles: readonly ShownCycle[];
  hidden: ReadonlySet<string>;
  onHidden: (hidden: ReadonlySet<string>) => void;
  archived: boolean;
  onArchived: (on: boolean) => void;
}) {
  function toggle(id: string) {
    const next = new Set(hidden);
    if (!next.delete(id)) next.add(id);
    onHidden(next);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-xs font-medium text-muted-foreground uppercase">
        Cycles
      </span>
      <ul aria-label="Cycles" className="flex flex-wrap gap-2">
        {cycles.map((cycle) => {
          const showing = !hidden.has(cycle.id);
          return (
            <li
              key={cycle.id}
              className={cn(
                "flex items-center rounded-full border",
                !showing && "opacity-50",
              )}
            >
              <button
                type="button"
                aria-pressed={showing}
                onClick={() => toggle(cycle.id)}
                className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 hover:bg-muted"
              >
                <span
                  aria-hidden
                  className={cn(
                    "inline-block size-2.5 shrink-0 rounded-full",
                    cycle.swatch,
                  )}
                />
                {cycle.name}
                {cycle.archived && <ArchivedBadge />}
              </button>
              {cycle.panel && (
                <CyclePanel name={cycle.name} panel={cycle.panel} />
              )}
            </li>
          );
        })}
      </ul>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Switch checked={archived} onCheckedChange={onArchived} />
        Show archived
      </label>
    </div>
  );
}

/** A Supplementary cycle's read-only panel, opened from its chip. */
function CyclePanel({
  name,
  panel,
}: {
  name: string;
  panel: NonNullable<ShownCycle["panel"]>;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${name} settings`}
          className="cursor-pointer rounded-full p-1 pr-2 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Cog6ToothIcon aria-hidden className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={name}
        className="flex w-80 flex-col gap-2 text-sm"
      >
        <span className="font-medium">{name}</span>
        <span>{panel.pattern}</span>
        <span className="text-muted-foreground">
          Milestone set: {panel.milestoneSet}
        </span>
        <Link to={panel.manage} className="self-start underline">
          Open on its legal entity
        </Link>
      </PopoverContent>
    </Popover>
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
 * Why nothing was approved or discarded, and, should it be Out of date
 * Drafts, the range of periods to generate again of each affected Cycle
 * (`cycle` a Supplementary cycle's id, blank for the Regular cycle).
 */
interface Refused {
  refusal: string;
  generateAgain?: { cycle: string; name: string; from: string; to: string }[];
}

/**
 * Why nothing was approved or discarded, with Reload, or, for Out of date
 * Drafts, Generate again for each affected Cycle, opening the form on its
 * range, named by its Cycle should there be more than one.
 */
function Refusal({ refusal, generateAgain }: Refused) {
  const { pathname, search } = useLocation();
  return (
    <p
      role="alert"
      className="flex flex-wrap items-center gap-3 text-sm font-medium text-destructive"
    >
      {refusal}
      {generateAgain ? (
        generateAgain.map(({ cycle, name, from, to }) => {
          const again = new URLSearchParams(keepScheduleSearch(search));
          if (cycle) again.set("cycle", cycle);
          again.set("from", from);
          again.set("to", to);
          return (
            <Button key={cycle} size="xs" variant="outline" asChild>
              <Link
                to={{ pathname: `${pathname}/generate`, search: `?${again}` }}
              >
                {generateAgain.length === 1
                  ? "Generate again"
                  : `Generate again: ${name}`}
              </Link>
            </Button>
          );
        })
      ) : (
        <Button size="xs" variant="outline" asChild>
          <Link to={{ pathname, search }} replace>
            Reload
          </Link>
        </Button>
      )}
    </p>
  );
}
