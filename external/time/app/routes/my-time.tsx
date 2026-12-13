import { useNudges } from "@poc/nudge/react-router";
import { Button } from "@poc/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import { useCallback, useState } from "react";
import { redirect, useSearchParams } from "react-router";

import { BalancesStrip } from "../components/balances-strip";
import { DeclinedAndCancelled } from "../components/declined-and-cancelled";
import { LeaveYears } from "../components/leave-years";
import { OutsideNotes } from "../components/outside-notes";
import { TimeOffDetail } from "../components/time-off-detail";
import { TimeOffForm, type TimeOffDraft } from "../components/time-off-form";
import { CalendarKey, YearCalendar } from "../components/year-calendar";
import { ownTimeOffAction } from "../data/time-off-actions.server";
import { shortDayText } from "../lib/days";
import { workerMay } from "../lib/own-time-off";
import { sectionPaths } from "../lib/sections";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { medium, useMatches, wide } from "../lib/use-matches";
import { workerYearOf } from "../lib/worker-year.server";

import type { Route } from "./+types/my-time";

/**
 * My time, for the User's own Worker: their Leave year as `workerYearOf`
 * reads it, and what they may do to the Time off opened (`workerMay`). A
 * User who owns no Worker has no My time, so goes to `/`, which opens the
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

const noDays: TimeOffDraft = { firstDay: "", lastDay: "" };

/**
 * My time: the Leave year's Balances, what Time off stands outside the
 * Start date and Leaving date in words, the Leave year as twelve months, a
 * switch to the year before or after, and a panel beside it with the key
 * under it, and the year's Declined and Cancelled Time off beneath.
 * Clicking a first and a last day, or "Request time off", opens the Time
 * off form in the panel; clicking Time off, or one in the list, opens it
 * there (`?timeoff=<id>`). Below `xl` the panel is a sheet, and the key
 * sits under the calendar. It refetches when a Nudge names the Worker
 * (ADR 0068): their request decided while they look.
 */
export default function MyTime({ loaderData }: Route.ComponentProps) {
  const {
    workerId,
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
    employed,
    outside,
  } = loaderData;
  useNudges({ kinds: ["worker"], id: workerId });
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
      today={today}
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
          <LeaveYears
            year={year}
            pathOf={(to) => `${sectionPaths.myTime}/${to}`}
          />
        </div>
      </header>
      <BalancesStrip
        balances={balances.filter((balance) => balance.year === year)}
      />
      <OutsideNotes notes={outside} />
      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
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
