import { Switch } from "@poc/ui/components/switch";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { data, redirect } from "react-router";

import {
  isAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { seenAs } from "../data/legal-entity-access.server";
import { requirePayGroupView } from "../lib/legal-entity-access.server";
import { AddOffCycle } from "../components/add-off-cycle";
import { SchedulesApprovalBar } from "../components/schedules-approval-bar";
import { Clashes } from "../components/schedules-clashes";
import {
  CyclesStrip,
  type ShownCycle,
} from "../components/schedules-cycles-strip";
import { SchedulesMonth } from "../components/schedules-month";
import { Refusal } from "../components/schedules-refusal";
import {
  SchedulesTimeline,
  type TimelineCycle,
} from "../components/schedules-timeline";
import { SchedulesYear } from "../components/schedules-year";
import { entitiesDataContext } from "../data/legal-entities.server";
import { payDateMilestone } from "../lib/milestone-sets";
import { schedulePayGroupPageOf } from "../lib/schedule-search";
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
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/schedules-pay-group-schedules";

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
 * Its Employer of record's Accounts see none of its Drafts. Nor do a
 * Payroll provider's members, who see its Live Schedules alone, no
 * Superseded one, with the Milestones those have and no Milestone set (ADR
 * 0110). Not found for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const { whole, employerOfRecord } = seenAs(
    await requirePayGroupView(context, {
      payGroupId: payGroup.id,
      accountId: legalEntity.accountId,
    }),
  );
  const toPayrollProvider = !whole && !employerOfRecord;
  /** The Draft and versions the User sees of `schedules`. */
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
              : (cycle.milestoneSet?.name ?? "None"),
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
  // From the earliest period with a Schedule, or Off-cycle's Pay date,
  // should it be past.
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
            // Wholly past: its Drafts can no longer be approved.
            past: period.first < schedulable[0]!.first,
            ...rowOf(draft, versions, moves, { toPayrollProvider }),
          };
        }),
    };
  });
  // Each Off-cycle, a row of its own: its Draft, else its Live Schedule,
  // or, with neither, its picked Pay date alone, as a period without one.
  const offCycleEntries = offCyclesListed.map(
    ({ offCycle, draft, versions, milestones }) => {
      const row = rowOf(draft, versions, moves, { toPayrollProvider });
      const columns = columnsOf(milestones, versions);
      const payOn =
        row.cells?.[columns.find(({ payDate }) => payDate)!.name]?.on ??
        offCycle.payDate;
      return {
        key: entryKeyOf(offCycle.id, ""),
        // Tagged as an Off-cycle, its Schedule named by the Off-cycle.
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
        // Its Pay date, as moved, past: its Draft can't be approved.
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
                : (shownSet ?? "None"),
            drafted: draft !== undefined,
          },
        };
      }),
    ],
    today,
    span,
    parties,
    calendar,
    // Only an Administrator approves, or adds an Off-cycle, and not while
    // it or its Legal Entity is Archived.
    payGroupId: payGroup.id,
    approves:
      !payGroup.archived &&
      !legalEntity.archived &&
      (await isAdministrator(context)),
    // Every Cycle's periods, then every Off-cycle, as the timeline shows
    // them, each by its key.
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

/**
 * Approves (`intent=approve`) or discards (`intent=discard`) the chosen
 * Drafts (`draft`, one per Draft) together, then shows the page again,
 * keeping the list's search; if any refusal applies, does nothing and
 * says why. Approving with Out of date Drafts chosen names them, each but
 * the Regular cycle's by its Cycle, an Off-cycle's as "Off-cycle" and its
 * name, offering to generate each affected Cycle's range, and each
 * affected Off-cycle, again.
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
    return data({ refusal: refusalWords[done.failure] }, { status: 400 });
  }
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const [supplementary, offCycles] = await Promise.all([
    entities.listPayGroupCycles(params.payGroupId),
    entities.listPayGroupOffCycles(params.payGroupId),
  ]);
  return data(
    outOfDateRefusalOf(done.outOfDate, {
      regularFrequency: found.payGroup.frequency,
      supplementary,
      offCycles,
    }),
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

type Entry = Route.ComponentProps["loaderData"]["entries"][number];

/** A period with a Draft to choose, of any Cycle, its label naming its Cycle. */
type Drafted = Entry & { draft: NonNullable<Entry["draft"]> };

/**
 * The Schedules tab: the Cycles strip, then the approval bar, while there
 * are Drafts to approve, over a List | Month | Year switch, the List (the
 * one timeline) first, with its Periods without a schedule toggle, off at
 * first, and the days with dates from more than one Cycle shown, should
 * there be any. Choosing a period in either calendar opens the List on
 * it. Approving or discarding keeps the view, and the month or year,
 * shown.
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
  // Kept as the Drafts change, so approving or discarding keeps them.
  const [withoutSchedules, setWithoutSchedules] = useState(false);
  const [place, setPlace] = useState<Place>(() => ({
    view: "List",
    month: monthOf(loaderData.today),
    year: partsOf(loaderData.today).year,
    hidden: new Set(),
  }));
  // Every Draft chosen afresh whenever the Drafts change.
  return (
    <SchedulesTab
      key={drafts.map(({ draft }) => draft.id).join()}
      {...loaderData}
      addsOffCycles={approves}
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
      place={place}
      onPlace={(changes) => setPlace((was) => ({ ...was, ...changes }))}
    />
  );
}

/** The Schedules tab's views. */
const views = ["List", "Month", "Year"] as const;

/**
 * Where the tab is: its view, the month Month shows (its 1st), the year
 * Year shows, and the Cycles whose Schedules it leaves out, by chip id.
 */
interface Place {
  view: (typeof views)[number];
  month: string;
  year: number;
  hidden: ReadonlySet<string>;
}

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
  withoutSchedules,
  onWithoutSchedules,
  place,
  onPlace,
  archived,
  onArchived,
  addsOffCycles,
  payGroupId,
}: Route.ComponentProps["loaderData"] & {
  /** Whether it offers Add off-cycle. */
  addsOffCycles: boolean;
  drafts: Drafted[];
  refusal: Refused | undefined;
  /** Whether the List shows the periods without a schedule. */
  withoutSchedules: boolean;
  onWithoutSchedules: (on: boolean) => void;
  place: Place;
  onPlace: (changes: Partial<Place>) => void;
  /** Whether Archived Supplementary cycles and their Schedules show. */
  archived: boolean;
  onArchived: (on: boolean) => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(drafts.map(({ draft }) => draft.id)),
  );
  const { view, hidden } = place;
  // The period chosen in a calendar, opened in the List, by its key.
  const [focus, setFocus] = useState<string>();
  const shown = entries.filter(({ cycle }) => !hidden.has(cycle.id));
  const choosable = new Set(drafts.map(({ draft }) => draft.id));
  // Only the Cycles shown clash.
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
      onPlace({ view: "List", hidden: new Set() });
    },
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
        onHidden={(next) => onPlace({ hidden: next })}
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
        {addsOffCycles && (
          <AddOffCycle payGroupId={payGroupId} payGroupName={payGroupName} />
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
              onClick={() => onPlace({ view: each })}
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
      {refusal && <Refusal payGroupId={payGroupId} {...refusal} />}
      {clashes.length > 0 && <Clashes clashes={clashes} />}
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
          clashes={clashDays}
        />
      ) : view === "Month" ? (
        <SchedulesMonth
          {...calendarProps}
          month={place.month}
          onMonth={(month) => onPlace({ month })}
        />
      ) : (
        <SchedulesYear
          {...calendarProps}
          year={place.year}
          onYear={(year) => onPlace({ year })}
        />
      )}
    </div>
  );
}
