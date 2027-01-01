import { Switch } from "@poc/ui/components/switch";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { toastSubmission } from "@poc/ui/react-router";
import { data, redirect, useFetcher } from "react-router";

import { seenAs } from "../data/legal-entity-access.server";
import {
  requirePayGroupManager,
  requirePayGroupView,
} from "../lib/legal-entity-access.server";
import { AddOffCycle } from "../components/add-off-cycle";
import { SchedulesApprovalBar } from "../components/schedules-approval-bar";
import { Clashes } from "../components/schedules-clashes";
import {
  CyclesStrip,
  type ShownCycle,
} from "../components/schedules-cycles-strip";
import { SchedulesMonth } from "../components/schedules-month";
import { Refusal, RefusalInDialog } from "../components/schedules-refusal";
import {
  SchedulesTimeline,
  type TimelineCycle,
} from "../components/schedules-timeline";
import { SchedulesYear } from "../components/schedules-year";
import { entitiesDataContext } from "../data/legal-entities.server";
import { payDateMilestone, type Party } from "../lib/milestone-sets";
import {
  schedulePayGroupPageOf,
  scheduleViews,
  useScheduleOptions,
  type ScheduleOptions,
  type ScheduleView,
} from "../lib/schedule-search";
import { calendarSpan, monthOf } from "../lib/schedules/calendar";
import { clashesOf } from "../lib/schedules/clashes";
import { cycleSwatchesOf } from "../lib/schedules/cycle-colours";
import {
  offCycleKeyOf,
  regularCycleOf,
  supplementaryCycleKeyOf,
} from "../lib/schedules/schedule-keys";
import {
  supplementaryCycleAnchor,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";
import {
  payDateStructureInWords,
  type PayDateStructure,
} from "../lib/pay-groups";
import { partsOf } from "../lib/schedules/days";
import {
  payPeriodLabel,
  payPeriodsFromTo,
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods";
import {
  outOfDateRefusalOf,
  refusalWords,
  type Refused,
} from "../lib/schedules/refusals";
import {
  calendarPeriodsOf,
  datesOf,
  entryKeyOf,
  offCycleTag,
  regularChip,
  rowOf,
} from "../lib/schedules/timeline-entries";
import { recordToasts } from "../lib/record-toasts";

import type { Route } from "./+types/schedules-pay-group-schedules";

export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const { whole, manages, employerOfRecord } = seenAs(
    await requirePayGroupView(context, {
      payGroupId: payGroup.id,
      accountId: legalEntity.accountId,
    }),
  );
  const toPayrollProvider = !whole && !employerOfRecord;
  const seen = <Draft, Version extends { state: "live" | "superseded" }>({
    draft,
    versions,
  }: {
    draft: Draft | undefined;
    versions: Version[];
  }) => ({
    // An Employer of record's Drafts are its own: its EOR workers' Accounts
    // see only what it has approved (ADR 0064).
    draft: whole ? draft : undefined,
    versions: toPayrollProvider
      ? versions.filter(({ state }) => state === "live")
      : versions,
  });
  /**
   * The Milestones of a set to show, those of `milestones`, its latest
   * version's, but for a Payroll provider's member only the ones
   * `versions` have dates for, as the set itself isn't theirs to see.
   */
  function columnsOf(
    milestones: readonly { name: string; side: string }[] | undefined,
    versions: readonly { dates: readonly { milestone: string }[] }[],
  ) {
    const dated = new Set(
      versions.flatMap(({ dates }) => dates.map(({ milestone }) => milestone)),
    );
    return (milestones ?? [payDateMilestone])
      .map(({ name, side }) => ({ name, payDate: side === "pay-date" }))
      .filter(
        ({ name, payDate }) => !toPayrollProvider || payDate || dated.has(name),
      );
  }
  const today = todayInUtc();
  const [supplementary, offCycles] = await Promise.all([
    entities.listPayGroupCycles(payGroup.id),
    entities.listPayGroupOffCycles(payGroup.id),
  ]);
  const swatches = cycleSwatchesOf([
    { id: regularChip, kind: "regular", createdAt: "" },
    ...supplementary.map(({ id, createdAt }) => ({
      id,
      kind: "supplementary" as const,
      createdAt,
    })),
    ...offCycles.map(({ id, createdAt }) => ({
      id,
      kind: "off-cycle" as const,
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
            milestoneSet: toPayrollProvider
              ? undefined
              : (cycle.milestoneSet?.name ?? "None yet"),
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
      (await entities.listCycleSchedules(key))
        .map((period) => ({ ...period, ...seen(period) }))
        .filter(({ draft, versions }) => draft || versions.length > 0),
    ),
  );
  const offCyclesListed = await Promise.all(
    offCycles.map(async (offCycle) => {
      const { draft, versions } = seen(
        await entities.listOffCycleSchedules(
          offCycleKeyOf(payGroup.id, offCycle.id),
        ),
      );
      const set =
        offCycle.milestoneSet &&
        (await entities.findMilestoneSet(offCycle.milestoneSet.id));
      return {
        offCycle,
        landing: await entities.offCyclePayDateLanding(
          payGroup.id,
          offCycle.id,
        ),
        draft,
        versions,
        milestones: set?.version.milestones,
      };
    }),
  );
  const moves = await entities.explainMoves([
    ...listedOf
      .flat()
      .flatMap(({ draft, versions }) => [
        ...(draft ? [draft] : []),
        ...versions,
      ]),
    ...offCyclesListed.flatMap(({ draft, versions }) => [
      ...(draft ? [draft] : []),
      ...versions,
    ]),
  ]);
  const span = calendarSpan(
    [
      ...listedOf.flat().map(({ first }) => first),
      ...offCyclesListed.flatMap(({ draft, versions }) =>
        [draft, ...versions].flatMap((each) =>
          each ? [each.dates[0]!.landed] : [],
        ),
      ),
    ],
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
      columns: columnsOf(
        milestones,
        listed.flatMap(({ versions }) => versions),
      ),
      periods: payPeriodsFromTo(structure, shownFrom, schedulable.at(-1)!.first)
        // Nothing more is made for an Archived cycle: only its Schedules show.
        .filter((period) => !shown.archived || schedules.has(period.first))
        .map((period) => {
          const { draft, versions = [] } = schedules.get(period.first) ?? {};
          return {
            first: period.first,
            last: period.last,
            label: payPeriodLabel(period, structure.frequency),
            past: period.first < schedulable[0]!.first,
            ...rowOf(draft, versions, moves, { toPayrollProvider }),
          };
        }),
    };
  });
  const offCycleEntries = offCyclesListed.map(
    ({ offCycle, draft, versions, milestones }) => {
      const row = rowOf(draft, versions, moves, { toPayrollProvider });
      const columns = columnsOf(milestones, versions);
      const payOn =
        row.cells?.[columns.find(({ payDate }) => payDate)!.name]?.on ??
        offCycle.payDate;
      return {
        key: entryKeyOf(offCycle.id, ""),
        cycle: {
          id: offCycle.id,
          name: offCycleTag,
          swatch: swatches.get(offCycle.id)!,
          archived: offCycle.archived,
        } satisfies TimelineCycle,
        milestones: columns,
        first: payOn,
        last: offCycle.payDate,
        label: offCycle.name,
        alwaysShown: true,
        past: payOn < today,
        ...row,
      };
    },
  );
  return {
    payGroupName: payGroup.name,
    cycles: [
      ...shownCycles.map(({ cycle }): ShownCycle => cycle),
      ...offCycles.map((offCycle, index): ShownCycle => {
        const { draft } = offCycleEntries[index]!;
        const { landing } = offCyclesListed[index]!;
        const shownSet = toPayrollProvider
          ? undefined
          : offCycle.milestoneSet?.name;
        return {
          id: offCycle.id,
          name: offCycle.name,
          swatch: swatches.get(offCycle.id)!,
          archived: offCycle.archived,
          offCycle: {
            id: offCycle.id,
            name: offCycle.name,
            payDate: offCycle.payDate,
            milestoneSetId: toPayrollProvider ? null : offCycle.milestoneSetId,
            milestoneSetName: shownSet,
            archived: offCycle.archived,
            landed: landing === offCycle.payDate ? undefined : landing,
            milestoneSet: toPayrollProvider
              ? undefined
              : offCycle.milestoneSetId === null
                ? shownSet
                  ? `Default (${shownSet})`
                  : "Default"
                : (shownSet ?? "None yet"),
            drafted: draft !== undefined,
          },
        };
      }),
    ],
    today,
    span,
    parties,
    calendar,
    payGroupId: payGroup.id,
    approves: manages && !payGroup.archived && !legalEntity.archived,
    entries: [
      ...shownCycles.flatMap(({ cycle, columns, periods }) =>
        periods.map((period) => ({
          ...period,
          key: entryKeyOf(cycle.id, period.first),
          cycle: cycle as TimelineCycle,
          milestones: columns,
        })),
      ),
      ...offCycleEntries,
    ],
  };
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requirePayGroupManager(context, params.payGroupId, { mutation: true });
  const form = await request.formData();
  const entities = context.get(entitiesDataContext);
  const chosen = form.getAll("draft").map(String);
  const done =
    form.get("intent") === "discard"
      ? await entities.discardSchedules(params.payGroupId, chosen)
      : await entities.approveSchedules(params.payGroupId, chosen);
  if (done.ok) return redirect(schedulePayGroupPageOf(url, params.payGroupId));
  if (done.failure === "notFound") throw data(null, { status: 404 });
  // Approved from another tab, whose dialog has gone: the page says why.
  const onPage = form.has("leaves");
  if (done.failure !== "outOfDate") {
    return data(
      { refusal: refusalWords[done.failure], onPage },
      { status: 400 },
    );
  }
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const [supplementary, offCycles] = await Promise.all([
    entities.listPayGroupCycles(params.payGroupId),
    entities.listPayGroupOffCycles(params.payGroupId),
  ]);
  return data(
    {
      ...outOfDateRefusalOf(done.outOfDate, {
        regularFrequency: found.payGroup.frequency,
        supplementary,
        offCycles,
      }),
      onPage,
    },
    { status: 400 },
  );
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, (form) => ({
    ...recordToasts(form),
    // Sent from another tab, whose dialog goes with it.
    ...(form.has("leaves") && { failedIn: "toast" }),
  }));
}

type Entry = Route.ComponentProps["loaderData"]["entries"][number];

type Drafted = Entry & { draft: NonNullable<Entry["draft"]> };

export default function SchedulesPayGroupSchedules({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { entries, approves } = loaderData;
  // In the address, so approving, discarding and a link keep them.
  const [options, setOptions] = useScheduleOptions();
  const archived = options.archivedCycles;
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
  // Every Draft chosen afresh whenever the Drafts change.
  return (
    <SchedulesTab
      key={drafts.map(({ draft }) => draft.id).join()}
      {...loaderData}
      addsOffCycles={approves}
      // Beside the others, unlike in the lists, so that their clashes show.
      cycles={loaderData.cycles.filter((cycle) => archived || !cycle.archived)}
      entries={loaderData.entries.filter(
        ({ cycle }) => archived || !cycle.archived,
      )}
      options={options}
      onOptions={setOptions}
      cycleIds={loaderData.cycles.map(({ id }) => id)}
      drafts={approves ? drafts : []}
      refusal={refusal}
    />
  );
}

const viewLabels = {
  list: "List",
  month: "Month",
  year: "Year",
} satisfies Record<ScheduleView, string>;

function SchedulesTab({
  cycles,
  entries,
  drafts,
  payGroupName,
  refusal,
  parties,
  calendar,
  span,
  today,
  options,
  onOptions,
  cycleIds,
  addsOffCycles,
  payGroupId,
}: Route.ComponentProps["loaderData"] & {
  addsOffCycles: boolean;
  drafts: Drafted[];
  refusal: (Refused & { onPage: boolean }) | undefined;
  options: ScheduleOptions;
  onOptions: (changes: Partial<ScheduleOptions>) => void;
  /** Every Cycle's, the Archived ones left out of `cycles` too. */
  cycleIds: readonly string[];
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(drafts.map(({ draft }) => draft.id)),
  );
  const { view, unscheduled } = options;
  const hidden = new Set(options.hide);
  const hiddenParties = new Set(options.hideHolidays);
  const todaysMonth = monthOf(today);
  const todaysYear = partsOf(today).year;
  // One the calendars don't reach falls back to today's.
  const month =
    options.month && options.month >= span.from && options.month <= span.to
      ? options.month
      : todaysMonth;
  const year =
    options.year &&
    options.year >= partsOf(span.from).year &&
    options.year <= partsOf(span.to).year
      ? options.year
      : todaysYear;
  const [focus, setFocus] = useState<string>();
  const generating = useFetcher();
  const refusing = refusal && { payGroupId, refused: refusal, generating };
  const shown = entries.filter(({ cycle }) => !hidden.has(cycle.id));
  const choosable = new Set(drafts.map(({ draft }) => draft.id));
  const clashes = clashesOf(
    shown.map((entry) => ({
      cycle: entry.cycle.id,
      entry,
      dates: datesOf(entry),
    })),
  );
  const clashDays = new Set(clashes.map(({ day }) => day));
  const calendarProps = {
    parties,
    calendar,
    periods: calendarPeriodsOf(
      shown,
      (id) => choosable.has(id) && !chosen.has(id),
    ),
    span,
    today,
    clashes: clashDays,
    onPeriod: (key: string) => {
      setFocus(key);
      onOptions({ view: "list", hide: [] });
    },
    hidden: hiddenParties,
    onHidden: (next: ReadonlySet<Party>) =>
      onOptions({ hideHolidays: [...next] }),
  };

  return (
    <div className="flex flex-col gap-3">
      <CyclesStrip
        cycles={cycles}
        payGroupId={payGroupId}
        payGroupName={payGroupName}
        manages={addsOffCycles}
        today={today}
        hidden={hidden}
        onHidden={(next) =>
          onOptions({ hide: cycleIds.filter((id) => next.has(id)) })
        }
        archived={options.archivedCycles}
        onArchived={(archivedCycles) => onOptions({ archivedCycles })}
      />
      <div className="flex flex-wrap items-center gap-3">
        {drafts.length > 0 && (
          <SchedulesApprovalBar
            chosen={drafts.filter(({ draft }) => chosen.has(draft.id))}
            payGroupName={payGroupName}
            refusal={refusing && <RefusalInDialog {...refusing} />}
          />
        )}
        {addsOffCycles && (
          <AddOffCycle payGroupId={payGroupId} payGroupName={payGroupName} />
        )}
        {view === "list" && (
          <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={unscheduled}
              onCheckedChange={(on) => onOptions({ unscheduled: on })}
            />
            Periods without a Schedule
          </label>
        )}
        <div className={cn(view !== "list" && "ml-auto")}>
          <ViewSwitch
            label="View"
            current={view}
            views={scheduleViews.map((each) => ({
              value: each,
              label: viewLabels[each],
            }))}
            onChoose={(chosen) => onOptions({ view: chosen })}
          />
        </div>
      </div>
      {refusal?.onPage && refusing && <Refusal {...refusing} />}
      {clashes.length > 0 && <Clashes clashes={clashes} />}
      {view === "list" ? (
        <SchedulesTimeline
          key={focus}
          entries={shown}
          // A period focused from a calendar shows, Schedule or not.
          withoutSchedules={
            unscheduled ||
            shown.some(
              (entry) => entry.key === focus && entry.status === "none",
            )
          }
          choosable={choosable}
          chosen={chosen}
          onChosen={setChosen}
          focus={focus}
          clashes={clashDays}
        />
      ) : view === "month" ? (
        <SchedulesMonth
          {...calendarProps}
          month={month}
          onMonth={(next) =>
            onOptions({ month: next === todaysMonth ? undefined : next })
          }
        />
      ) : (
        <SchedulesYear
          {...calendarProps}
          year={year}
          onYear={(next) =>
            onOptions({ year: next === todaysYear ? undefined : next })
          }
        />
      )}
    </div>
  );
}
