import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import { useCallback, useState, useSyncExternalStore } from "react";
import { data, Link, redirect, useSearchParams } from "react-router";

import { BalancesStrip } from "../components/balances-strip";
import { TimeOffDetail } from "../components/time-off-detail";
import { TimeOffForm, type TimeOffDraft } from "../components/time-off-form";
import { CalendarKey, YearCalendar } from "../components/year-calendar";
import { policiesDataContext } from "../data/policies.server";
import { ownTimeOffAction } from "../data/time-off-actions.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timeDataContext } from "../data/workers.server";
import { balancesOf } from "../lib/balances";
import { partsOf, shortDayText } from "../lib/days";
import { leaveYearBounds, leaveYearOn, yearOf } from "../lib/leave-year";
import { workerMay } from "../lib/own-time-off";
import { sectionPaths } from "../lib/sections";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { spanText, stateNames } from "../lib/time-off";
import type { OfferedType } from "../lib/time-off-forms";
import { historyLines } from "../lib/time-off-history";
import { todayContext } from "../lib/today.server";
import { colourIndexes } from "../lib/type-colours";
import { workingCalendarOf } from "../lib/working-days";

import type { Route } from "./+types/my-time";

/**
 * My time, for the User's own Worker, in the Leave year `:year` starts in,
 * or without it the one today falls in: their Leave year's start from their
 * Effective Policy, their Working days in it, their Standing Time off in
 * it, the Types they may ask for, and their Balances in it and the Leave
 * years either side, Adjustments included, which the form says what a request leaves of. A User who owns no Worker has no My
 * time, so goes to `/`, which opens the section they do have. A `:year`
 * that isn't a year is Not found.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) throw redirect("/");
  const today = context.get(todayContext);
  const timeOffData = context.get(timeOffDataContext);
  const found = await timeOffData.workerPolicy(myTime);
  if (!found) throw data(null, { status: 404 });
  const { worker, policy } = found;
  const year = yearOf(params.year, policy.leaveYear, today);
  if (year === undefined) throw data(null, { status: 404 });
  const bounds = leaveYearBounds(policy.leaveYear, year);
  // Opened Time off, `?timeoff=<id>`: one the User may not see drops the
  // parameter quietly; one in another Leave year goes to that year.
  const url = new URL(request.url);
  const openedId = url.searchParams.get("timeoff");
  const opened =
    openedId === null
      ? undefined
      : await timeOffData.ownTimeOff(myTime, openedId);
  if (openedId !== null) {
    if (!opened) {
      url.searchParams.delete("timeoff");
      throw redirect(`${url.pathname}${url.search}`);
    }
    const itsYear = leaveYearOn(policy.leaveYear, opened.timeOff.firstDay);
    if (itsYear !== year || params.year === undefined) {
      throw redirect(`${sectionPaths.myTime}/${itsYear}${url.search}`);
    }
  }
  // The year after too, so the form counts days picked past the Leave year.
  const years = [];
  for (
    let calendarYear = partsOf(bounds.start).year;
    calendarYear <= partsOf(bounds.end).year + 1;
    calendarYear++
  ) {
    years.push(calendarYear);
  }
  const [input, types, standing, settled, days, adjustments] =
    await Promise.all([
      context.get(timeDataContext).workingCalendarInput(myTime, years),
      context.get(policiesDataContext).listTypes(),
      timeOffData.standingTimeOff(myTime, bounds.start, bounds.end),
      timeOffData.declinedAndCancelled(myTime, bounds.start, bounds.end),
      timeOffData.standingDays(
        myTime,
        leaveYearBounds(policy.leaveYear, year - 1).start,
        leaveYearBounds(policy.leaveYear, year + 1).end,
      ),
      timeOffData.adjustments(myTime),
    ]);
  if (!input) throw data(null, { status: 404 });
  const colours = colourIndexes(types.map(({ id }) => id));
  const offered = policy.types.map(({ type, settings }): OfferedType => ({
    id: type.id,
    name: type.name,
    family: type.family,
    approval: settings.approval,
    backdating: settings.backdating,
  }));
  const shownTypes = new Set([
    ...offered.map(({ id }) => id),
    ...standing.map(({ typeId }) => typeId),
  ]);
  const balances = [year - 1, year, year + 1].flatMap((leaveYear) =>
    balancesOf({
      leaveYear: policy.leaveYear,
      types: policy.types,
      year: leaveYear,
      startDate: worker.startDate,
      days,
      today,
      adjustments,
    }).map((balance) => ({
      ...balance,
      colour: colours[balance.type.id] ?? 0,
    })),
  );
  return {
    year,
    bounds,
    balances,
    today,
    calendar: workingCalendarOf(input),
    offered,
    timeOff: standing.map((piece) => ({
      ...piece,
      colour: colours[piece.typeId] ?? 0,
    })),
    declinedAndCancelled: settled,
    opened: opened && {
      ...opened.timeOff,
      colour: colours[opened.timeOff.typeId] ?? 0,
      history: historyLines(opened.history),
      may: workerMay(
        opened.timeOff,
        policy.types.find(({ type }) => type.id === opened.timeOff.typeId)
          ?.settings.backdating,
        today,
      ),
    },
    keyTypes: types
      .filter(({ id }) => shownTypes.has(id))
      .map(({ id, name }) => ({ id, name, colour: colours[id] ?? 0 })),
  };
}

/**
 * Adds the Time off My time's form sends, for the User's own Worker alone:
 * nobody acts on My time for someone else.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) notPermitted();
  return ownTimeOffAction(request, context, myTime);
}

export function meta() {
  return [{ title: "My time" }];
}

/** From `xl` up, where the panel sits beside the calendar. */
const wide = "(min-width: 80rem)";
/** From `md` up, where the sheet comes from the right, not the bottom. */
const medium = "(min-width: 48rem)";

/** Whether `query` matches: true where it can't be told, as in tests. */
function useMatches(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener("change", changed);
      return () => list?.removeEventListener("change", changed);
    },
    () => window.matchMedia?.(query).matches ?? true,
    () => true,
  );
}

const noDays: TimeOffDraft = { firstDay: "", lastDay: "" };

/**
 * My time: the Leave year's Balances, the Leave year as twelve months, a
 * switch to the year before or after, and a panel beside it with the key
 * under it, and the year's Declined and Cancelled Time off beneath.
 * Clicking a first and a last day, or "Request time off", opens the Time
 * off form in the panel; clicking Time off, or one in the list, opens it
 * there (`?timeoff=<id>`). Below `xl` the panel is a sheet, and the key
 * sits under the calendar.
 */
export default function MyTime({ loaderData }: Route.ComponentProps) {
  const {
    year,
    bounds,
    balances,
    today,
    calendar,
    offered,
    timeOff,
    keyTypes,
    declinedAndCancelled,
    opened,
  } = loaderData;
  const isWide = useMatches(wide);
  const isMedium = useMatches(medium);
  const [, setSearchParams] = useSearchParams();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<TimeOffDraft>(noDays);
  // Whether the next click on the calendar gives the last day.
  const [awaitingLast, setAwaitingLast] = useState(false);

  const open = useCallback(
    (id: string | undefined) =>
      setSearchParams(
        (params) => {
          if (id) params.set("timeoff", id);
          else params.delete("timeoff");
          return params;
        },
        { preventScrollReset: true },
      ),
    [setSearchParams],
  );
  const close = useCallback(() => {
    setComposing(false);
    setDraft(noDays);
    setAwaitingLast(false);
  }, []);
  const compose = (next: TimeOffDraft, last: boolean) => {
    if (opened) open(undefined);
    setDraft(next);
    setAwaitingLast(last);
    setComposing(true);
  };

  const pickDay = (date: string, held?: string) => {
    if (!awaitingLast && held) {
      close();
      open(held);
      return;
    }
    if (!awaitingLast) {
      compose({ firstDay: date, lastDay: date }, true);
      return;
    }
    setDraft(({ firstDay }) =>
      date < firstDay
        ? { firstDay: date, lastDay: firstDay }
        : { firstDay, lastDay: date },
    );
    setAwaitingLast(false);
  };
  const changeDraft = (next: TimeOffDraft) => {
    setDraft(next);
    setAwaitingLast(false);
  };

  const form = (
    <TimeOffForm
      // A fresh form, its Type and Half days unchosen, for each request.
      key={composing ? "composing" : "idle"}
      types={offered}
      calendar={calendar}
      today={today}
      balances={balances}
      draft={draft}
      onDraftChange={changeDraft}
      onDone={close}
      onCancel={close}
    />
  );
  const detail = opened && (
    <TimeOffDetail
      key={opened.id}
      timeOff={opened}
      calendar={calendar}
      onClose={() => open(undefined)}
    />
  );

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">My time</h1>
          <p className="text-sm text-muted-foreground">
            Leave year {shortDayText(bounds.start)} – {shortDayText(bounds.end)}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Button onClick={() => compose(noDays, false)}>
            Request time off
          </Button>
          <nav aria-label="Leave years" className="flex items-center gap-1">
            <YearLink year={year - 1} label="Previous Leave year">
              <ChevronLeftIcon aria-hidden className="size-4" />
            </YearLink>
            <span className="w-12 text-center font-medium tabular-nums">
              {year}
            </span>
            <YearLink year={year + 1} label="Next Leave year">
              <ChevronRightIcon aria-hidden className="size-4" />
            </YearLink>
          </nav>
        </div>
      </header>
      <BalancesStrip
        balances={balances.filter((balance) => balance.year === year)}
      />
      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <YearCalendar
            bounds={bounds}
            today={today}
            calendar={calendar}
            timeOff={timeOff}
            picked={
              composing && draft.firstDay
                ? { firstDay: draft.firstDay, lastDay: draft.lastDay }
                : undefined
            }
            onPickDay={pickDay}
          />
          <DeclinedAndCancelled timeOff={declinedAndCancelled} />
        </div>
        <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:w-80 xl:shrink-0 xl:self-start">
          {isWide && (
            <section
              aria-label="Panel"
              className="flex min-h-40 flex-col gap-3 rounded-xl border p-4"
            >
              {detail ??
                (composing ? (
                  <>
                    <h2 className="font-medium">Time off</h2>
                    {form}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Click a first and a last day on the calendar to ask for time
                    off, or click your time off to open it.
                  </p>
                ))}
            </section>
          )}
          <CalendarKey types={keyTypes} />
        </aside>
      </div>
      {!isWide && (
        // Opened once the last day is clicked, so the calendar can be.
        <Sheet
          open={detail !== undefined || (composing && !awaitingLast)}
          onOpenChange={(isOpen) => {
            if (isOpen) return;
            if (opened) open(undefined);
            else close();
          }}
        >
          <SheetContent
            side={isMedium ? "right" : "bottom"}
            className="overflow-y-auto p-4"
          >
            <SheetHeader className="p-0">
              <SheetTitle>Time off</SheetTitle>
              <SheetDescription>
                {detail
                  ? "What it is, what happened to it, and what you can do."
                  : "Click a first and a last day on the calendar, or pick them here."}
              </SheetDescription>
            </SheetHeader>
            {detail ?? form}
          </SheetContent>
        </Sheet>
      )}
    </main>
  );
}

/**
 * The Leave year's Declined and Cancelled Time off, each opening in the
 * panel as Time off on the calendar does.
 */
function DeclinedAndCancelled({
  timeOff,
}: {
  timeOff: readonly {
    id: string;
    typeName: string;
    state: keyof typeof stateNames;
    firstDay: string;
    lastDay: string | null;
    startsAfternoon: boolean;
    endsMorning: boolean;
  }[];
}) {
  return (
    <section
      aria-labelledby="declined-and-cancelled"
      className="flex flex-col gap-2"
    >
      <h2 id="declined-and-cancelled" className="text-sm font-medium">
        Declined and cancelled
      </h2>
      {timeOff.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None in this Leave year.
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {timeOff.map((piece) => (
            <li key={piece.id}>
              <Link
                to={{ search: `?timeoff=${piece.id}` }}
                preventScrollReset
                className="hover:underline"
              >
                {piece.typeName},{" "}
                {piece.lastDay === null
                  ? `from ${shortDayText(piece.firstDay)}`
                  : spanText({ ...piece, lastDay: piece.lastDay })}{" "}
                <span className="text-muted-foreground">
                  ({stateNames[piece.state]})
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A link to My time in the Leave year starting in `year`. */
function YearLink({
  year,
  label,
  children,
}: {
  year: number;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={`${sectionPaths.myTime}/${year}`}
      aria-label={label}
      className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted"
    >
      {children}
    </Link>
  );
}
