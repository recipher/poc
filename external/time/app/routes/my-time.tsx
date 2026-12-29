import { useNudges } from "@poc/nudge/react-router";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useCallback, useState } from "react";
import { Link, redirect, useSearchParams } from "react-router";

import {
  ArrivalCardActions,
  ArrivalDialog,
} from "../components/arrival-dialogs";
import { BalancesStrip } from "../components/balances-strip";
import { DeclinedAndCancelled } from "../components/declined-and-cancelled";
import { LeaveYears } from "../components/leave-years";
import { byStartDateText, leaveYearsText } from "../lib/leave-year-names";
import {
  OccasionDialog,
  OccasionRowActions,
} from "../components/occasion-dialog";
import { OutsideNotes } from "../components/outside-notes";
import { TimeHeader } from "../components/time-header";
import { TimeOffDetail } from "../components/time-off-detail";
import { TimeOffForm, type TimeOffDraft } from "../components/time-off-form";
import { CalendarKey, YearCalendar } from "../components/year-calendar";
import { ownTimeOffAction } from "../data/time-off-actions.server";
import {
  type ArrivalEditing,
  openingArrival,
  useOpening,
} from "../lib/arrival-opening";
import { mayChange, type OccasionEditing } from "../lib/occasion-opening";
import { workerMay } from "../lib/own-time-off";
import { sectionPaths } from "../lib/sections";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { useMatches, wide } from "../lib/use-matches";
import { workerYearOf } from "../lib/worker-year.server";

import type { Route } from "./+types/my-time";

/**
 * My time off, for the User's own Worker: their Leave year as `workerYearOf`
 * reads it, and what they may do to the Time off opened (`workerMay`). A
 * User who owns no Worker has no My time off, so goes to `/`, which opens the
 * section they do have.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) throw redirect("/");
  const { policy, view } = await workerYearOf(context, request, {
    workerId: myTime,
    year: params.year,
    path: sectionPaths.myTime,
  });
  const { opened } = view;
  return {
    ...view,
    workerId: myTime,
    opened: opened && {
      ...opened,
      may: workerMay(
        opened,
        policy.types.find(({ type }) => type.id === opened.typeId)?.settings
          .backdating,
        view.today,
      ),
    },
  };
}

/**
 * Adds the Time off My time off's form sends, for the User's own Worker alone:
 * nobody acts on My time off for someone else.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) notPermitted();
  return ownTimeOffAction(request, context, myTime);
}

export function meta() {
  return [{ title: "My time off" }];
}

const noDays: TimeOffDraft = { firstDay: "", lastDay: "" };

/**
 * My time off: the Leave year's Balances, what Time off stands outside the
 * Start date and Leaving date in words, the Leave year as twelve months, a
 * switch above it to the year before or after, and a panel beside it, from
 * `xl` up, with a hint and the key under it, and the year's Declined and
 * Cancelled Time off beneath. Clicking a first and a last day, or "Request
 * time off", opens the Time off form in a dialog; clicking Time off, or one
 * in the list, opens it in a dialog too (`?timeoff=<id>`). Below `xl` the
 * key sits under the calendar. It refetches when a Nudge names the Worker
 * (ADR 0068): their request decided while they look. Each Arrival's
 * cards put its actual date in and open it (`?arrival=<id>`), to edit
 * while they may, as its leave does when opened; what of its leave a
 * moved Window leaves outside is said under the Balances.
 */
export default function MyTime({ loaderData }: Route.ComponentProps) {
  const {
    workerId,
    year,
    yearBefore,
    yearAfter,
    bounds,
    shown,
    byStartDate,
    balances,
    brokenLimits,
    requirements,
    rollingCards,
    occasionCards,
    arrivalCards,
    today,
    calendar,
    offered,
    arrivals,
    occasions,
    timeOff,
    keyTypes,
    declinedAndCancelled,
    opened,
    employed,
    outside,
    arrivalOutside,
    archived,
    typeNames,
    openedArrival,
    openedOccasion,
  } = loaderData;
  useNudges({ kinds: ["worker"], id: workerId });
  const isWide = useMatches(wide);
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
  const openArrival = useOpening("arrival");
  const editing: ArrivalEditing = {
    role: "worker",
    archived,
    typeNames,
    calendar,
    today,
  };
  const openOccasion = useOpening("for");
  const editingOccasion: OccasionEditing = {
    role: editing.role,
    archived,
    offered,
    typeNames,
    worker: {
      startDate: employed.startDate,
      patterns: calendar.patterns ?? [],
      calendar,
      today,
    },
  };
  const itsFor = occasions.find(({ id }) => id === opened?.occasion?.id);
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
      arrivals={arrivals}
      occasions={occasions}
      standing={timeOff}
      employed={employed}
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
      standing={timeOff}
      employed={employed}
      today={today}
      arrival={openingArrival(arrivals, opened.arrivalId, editing, openArrival)}
      onChangeWhatFor={
        itsFor && mayChange(itsFor, editingOccasion)
          ? () => openOccasion(itsFor.id)
          : undefined
      }
      onClose={() => open(undefined)}
    />
  );

  return (
    <>
      <TimeHeader
        action={
          <Button size="sm" onClick={() => compose(noDays, false)}>
            Request time off
          </Button>
        }
      />
      <main className="flex flex-1 flex-col gap-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            {leaveYearsText(shown)}
          </p>
          <Link
            to={`${sectionPaths.myTime}/working-pattern`}
            className="text-sm font-medium underline"
          >
            My Working pattern
          </Link>
        </div>
        <BalancesStrip
          balances={balances.filter((balance) => balance.year === year)}
          rolling={rollingCards}
          occasions={occasionCards}
          arrivals={arrivalCards}
          timeOff={timeOff}
          brokenLimits={brokenLimits}
          requirements={requirements}
          today={today}
          occasionActions={(id) => (
            <OccasionRowActions
              occasion={occasions.find((one) => one.id === id)}
              editing={editingOccasion}
              onOpen={openOccasion}
            />
          )}
          arrivalActions={(card) => (
            <ArrivalCardActions
              arrival={arrivals.find(({ id }) => id === card.arrivalId)}
              first={card.first}
              editing={editing}
              onOpen={openArrival}
            />
          )}
        />
        <OutsideNotes notes={outside} />
        <OutsideNotes
          notes={arrivalOutside}
          label="Outside an Arrival’s Window"
        />
        <div className="flex flex-col gap-6 xl:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            <div className="-mb-3 flex">
              <LeaveYears
                shown={shown}
                before={yearBefore}
                after={yearAfter}
                pathOf={(to) => `${sectionPaths.myTime}/${to}`}
                goesBy={
                  byStartDate
                    ? byStartDateText(employed.startDate, false)
                    : undefined
                }
              />
            </div>
            <YearCalendar
              bounds={bounds}
              today={today}
              calendar={calendar}
              timeOff={timeOff}
              employed={employed}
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
                <p className="text-sm text-muted-foreground">
                  {awaitingLast
                    ? "Now click the last day."
                    : "Click a first and a last day on the calendar to ask for time off, or click your time off to open it."}
                </p>
              </section>
            )}
            <CalendarKey types={keyTypes} />
          </aside>
        </div>
        <Dialog
          open={detail !== undefined}
          onOpenChange={(isOpen) => {
            if (!isOpen) open(undefined);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Time off</DialogTitle>
              <DialogDescription>
                What it is, what happened to it, and what you can do.
              </DialogDescription>
            </DialogHeader>
            {detail}
          </DialogContent>
        </Dialog>
        <ArrivalDialog
          arrival={arrivals.find(({ id }) => id === openedArrival?.id)}
          history={openedArrival?.history ?? []}
          editing={editing}
          onClose={() => openArrival(undefined)}
        />
        <OccasionDialog
          occasion={occasions.find(({ id }) => id === openedOccasion?.id)}
          history={openedOccasion?.history ?? []}
          editing={editingOccasion}
          onClose={() => openOccasion(undefined)}
        />
        <Dialog
          // Opened once the last day is clicked, so the calendar can be.
          open={composing && !awaitingLast}
          onOpenChange={(isOpen) => {
            if (!isOpen) close();
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Request time off</DialogTitle>
              <DialogDescription>
                Pick a Type and the days: the form says what they count and what
                happens next.
              </DialogDescription>
            </DialogHeader>
            {form}
          </DialogContent>
        </Dialog>
      </main>
    </>
  );
}
