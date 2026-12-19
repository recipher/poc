import {
  Cog6ToothIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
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
import { useId, useState } from "react";
import {
  data,
  Link,
  redirect,
  useFetcher,
  useLocation,
  useParams,
} from "react-router";

import {
  isAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { requirePayGroupView } from "../lib/legal-entity-access.server";
import { AddOffCycle } from "../components/add-off-cycle";
import {
  OffCyclePanel,
  type OffCyclePanelOf,
} from "../components/off-cycle-panel";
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
import {
  calendarSpan,
  monthOf,
  type CalendarPeriod,
} from "../lib/schedules/calendar";
import {
  clashesOf,
  type Clash,
  type ClashingSchedule,
} from "../lib/schedules/clashes";
import { cycleSwatchesOf } from "../lib/schedules/cycle-colours";
import {
  offCycleKeyOf,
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
 * A Cycle or Off-cycle as the Schedules tab's Cycles strip shows it: its
 * chip's id (`regular` for the Regular cycle), name and swatch, an
 * Off-cycle's panel, and, for a Supplementary cycle, its read-only panel:
 * its pattern in words, its Milestone set, and where it's managed, on its
 * Legal Entity's Supplementary cycles tab.
 */
interface ShownCycle extends TimelineCycle {
  offCycle?: OffCyclePanelOf;
  panel?: { pattern: string; milestoneSet: string; manage: string };
}

/** An Off-cycle's rows' Cycle, as the timeline tags them. */
const offCycleTag = "Off-cycle";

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
  const offCyclesListed = await Promise.all(
    offCycles.map(async (offCycle) => {
      const { draft, versions } = await entities.listOffCycleSchedules(
        offCycleKeyOf(payGroup.id, offCycle.id),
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
        // As for a Cycle's period (ADR 0064).
        draft: employerOfRecord ? undefined : draft,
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
  // Each Off-cycle, a row of its own: its Draft, else its Live Schedule,
  // or, with neither, its picked Pay date alone, as a period without one.
  const offCycleEntries = offCyclesListed.map(
    ({ offCycle, draft, versions, milestones }) => {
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
      const columns = (milestones ?? [payDateMilestone]).map(
        ({ name, side }) => ({ name, payDate: side === "pay-date" }),
      );
      const payOn =
        (shownSchedule &&
          cells?.[columns.find(({ payDate }) => payDate)!.name]?.on) ??
        offCycle.payDate;
      const periodStatus: PeriodStatus = draft
        ? { kind: "draft", replaces: live?.number, outOfDate: draft.outOfDate }
        : live
          ? { kind: "live", number: live.number }
          : { kind: "none" };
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
    },
  );
  return {
    payGroupName: payGroup.name,
    cycles: [
      ...shownCycles.map(({ cycle }): ShownCycle => cycle),
      ...offCycles.map((offCycle, index): ShownCycle => {
        const { draft } = offCycleEntries[index]!;
        const { landing } = offCyclesListed[index]!;
        const shownSet = offCycle.milestoneSet?.name;
        return {
          id: offCycle.id,
          name: offCycle.name,
          swatch: swatches.get(offCycle.id)!,
          archived: offCycle.archived,
          offCycle: {
            id: offCycle.id,
            name: offCycle.name,
            payDate: offCycle.payDate,
            milestoneSetId: offCycle.milestoneSetId,
            milestoneSetName: shownSet,
            archived: offCycle.archived,
            landed: landing === offCycle.payDate ? undefined : landing,
            milestoneSet:
              offCycle.milestoneSetId === null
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
 * A row's key on the timeline: its Cycle's chip id and its period's first
 * day, or, for an Off-cycle's one row, its id and `""`.
 */
const entryKeyOf = (cycleId: string, first: string) => `${cycleId}/${first}`;

/** Why nothing was approved or discarded, as the page says it. */
const refusals: Record<Exclude<ApproveRefusal, "notFound">, string> = {
  changed:
    "Some of these drafts have changed since the page loaded. Reload to see them as they are now.",
  periodPast: "A chosen pay period is past now. Reload to see today’s.",
  supplementaryCycleArchived:
    "A chosen draft’s supplementary cycle has been archived, so its schedules can’t be approved. Reload to see them as they are now.",
  offCycleArchived:
    "A chosen draft’s off-cycle has been archived, so its schedule can’t be approved. Reload to see them as they are now.",
  payDatePast:
    "A chosen off-cycle’s pay date is past now: pick a new one to generate it again.",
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
    return data({ refusal: refusals[done.failure] }, { status: 400 });
  }
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const [supplementary, offCycles] = await Promise.all([
    entities.listPayGroupCycles(params.payGroupId),
    entities.listPayGroupOffCycles(params.payGroupId),
  ]);
  // Each affected Cycle, in the refusal's order, with its periods.
  const affected: {
    // Its Supplementary cycle's id, `null` for the Regular cycle.
    cycle: { id: string | null; name: string; frequency: PayFrequency };
    periods: PayPeriod[];
  }[] = [];
  // Then each affected Off-cycle.
  const offCyclesAffected: { id: string; name: string }[] = [];
  for (const each of done.outOfDate) {
    if (each.kind === "off-cycle") {
      const { offCycleId } = each.offCycle;
      const offCycle = offCycles.find(({ id }) => id === offCycleId)!;
      offCyclesAffected.push({ id: offCycleId, name: offCycle.name });
      continue;
    }
    const { cycle } = each;
    const period = { first: each.first, last: each.last };
    const id = supplementaryCycleIdOf(cycle);
    const shown =
      id === null
        ? { id, name: "Regular", frequency: found.payGroup.frequency }
        : supplementary.find((each) => each.id === id)!;
    const last = affected.at(-1);
    if (last?.cycle.id === shown.id) last.periods.push(period);
    else affected.push({ cycle: shown, periods: [period] });
  }
  const labels = [
    ...affected.flatMap(({ cycle, periods }) =>
      periods.map((period) => {
        const label = payPeriodLabel(period, cycle.frequency);
        return cycle.id === null ? label : `${cycle.name} ${label}`;
      }),
    ),
    ...offCyclesAffected.map(({ name }) => `${offCycleTag} ${name}`),
  ];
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
      generateOffCyclesAgain: offCyclesAffected,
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
      {refusal && <Refusal {...refusal} />}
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

/**
 * The Cycles strip: a chip for each Cycle, in its swatch, that shows or
 * hides its Schedules on the List, and, for a Supplementary cycle, a
 * settings button opening its panel: its pattern and Milestone set,
 * read-only, and a link to it on its Legal Entity's Supplementary cycles
 * tab, where it's managed, and, for an Off-cycle, its panel, where it's
 * managed; an Archived one's marked so. Then Show archived, which shows
 * the Archived ones.
 */
function CyclesStrip({
  cycles,
  payGroupId,
  payGroupName,
  manages,
  today,
  hidden,
  onHidden,
  archived,
  onArchived,
}: {
  cycles: readonly ShownCycle[];
  payGroupId: string;
  payGroupName: string;
  /** Whether an Off-cycle's panel offers its actions. */
  manages: boolean;
  today: string;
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
              {cycle.offCycle && (
                <OffCyclePanel
                  offCycle={cycle.offCycle}
                  payGroupId={payGroupId}
                  payGroupName={payGroupName}
                  manages={manages}
                  today={today}
                />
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

/** An entry as clashes are found among them. */
type ClashingEntry = ClashingSchedule & { entry: Entry };

/** An entry's shown Schedule's dates, each Milestone's, in its set's order. */
const datesOf = (entry: Entry) =>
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
function calendarPeriodsOf(
  entries: readonly Entry[],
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

/**
 * The days with dates from more than one Cycle shown, "n days have dates
 * from more than one cycle", each naming its Schedules, by Cycle and
 * period, and Milestones. Nothing is refused for them.
 */
function Clashes({ clashes }: { clashes: readonly Clash<ClashingEntry>[] }) {
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
    >
      <h3 id={heading} className="flex items-center gap-2 font-medium">
        <ExclamationTriangleIcon
          aria-hidden
          className="size-4 text-amber-600"
        />
        {clashes.length === 1
          ? "1 day has dates from more than one cycle"
          : `${clashes.length} days have dates from more than one cycle`}
      </h3>
      <ul className="mt-1 ml-6 list-disc text-xs">
        {clashes.map(({ day, dates }) => (
          <li key={day}>
            {dayLabel(day)} {day.slice(0, 4)}:{" "}
            {dates
              .map(
                ({ schedule: { entry }, milestone }) =>
                  `${entry.cycle.name} ${entry.label} ${milestone}`,
              )
              .join(", ")}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Why nothing was approved or discarded, and, should it be Out of date
 * Drafts, the range of periods to generate again of each affected Cycle
 * (`cycle` a Supplementary cycle's id, blank for the Regular cycle), and
 * each affected Off-cycle.
 */
interface Refused {
  refusal: string;
  /** Each affected Cycle, by its Supplementary cycle's id, `null` for the Regular cycle. */
  generateAgain?: {
    cycle: string | null;
    name: string;
    from: string;
    to: string;
  }[];
  /** Each affected Off-cycle, generated again from here. */
  generateOffCyclesAgain?: { id: string; name: string }[];
}

/**
 * Why nothing was approved or discarded, with Reload, or, for Out of date
 * Drafts, Generate again for each affected Cycle, opening the form on its
 * range, and for each affected Off-cycle, generating it at once, each
 * named by its Cycle or Off-cycle should there be more than one.
 */
function Refusal({
  refusal,
  generateAgain,
  generateOffCyclesAgain = [],
}: Refused) {
  const { pathname, search } = useLocation();
  const generating = useFetcher();
  const { payGroupId } = useParams();
  const many = (generateAgain?.length ?? 0) + generateOffCyclesAgain.length > 1;
  return (
    <p
      role="alert"
      className="flex flex-wrap items-center gap-3 text-sm font-medium text-destructive"
    >
      {refusal}
      {generateAgain?.map(({ cycle, name, from, to }) => {
        const again = new URLSearchParams(keepScheduleSearch(search));
        if (cycle !== null) again.set("cycle", cycle);
        again.set("from", from);
        again.set("to", to);
        return (
          <Button
            key={cycle ?? regularChip}
            size="xs"
            variant="outline"
            asChild
          >
            <Link
              to={{ pathname: `${pathname}/generate`, search: `?${again}` }}
            >
              {many ? `Generate again: ${name}` : "Generate again"}
            </Link>
          </Button>
        );
      })}
      {generateOffCyclesAgain.map(({ id, name }) => (
        <Button
          key={id}
          size="xs"
          variant="outline"
          disabled={generating.state !== "idle"}
          onClick={() =>
            void generating.submit(
              { intent: "generate", offCycleId: id, name },
              {
                method: "post",
                action: `/schedules/${payGroupId}/off-cycle${keepScheduleSearch(search)}`,
              },
            )
          }
        >
          {many ? `Generate again: ${offCycleTag} ${name}` : "Generate again"}
        </Button>
      ))}
      {!generateAgain && (
        <Button size="xs" variant="outline" asChild>
          <Link to={{ pathname, search }} replace>
            Reload
          </Link>
        </Button>
      )}
    </p>
  );
}
