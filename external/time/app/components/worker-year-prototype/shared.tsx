/** PROTOTYPE, throwaway: what every variant is built from. */
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Flag } from "@poc/ui/components/flag";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useState } from "react";

import { BalancesStrip, type CardExtra } from "../balances-strip";
import { TimeOffForm } from "../time-off-form";
import { YearCalendar } from "../year-calendar";
import { calendar, type Person, people, today, type Year } from "./model";
import { madeUp, type Page } from "./page";

export function Cards({
  page: { person, view },
  year,
  extra,
}: {
  page: Page;
  year: Year;
  extra?: CardExtra;
}) {
  return (
    <BalancesStrip
      balances={[{ ...year.balance, colour: 0, strip: [] }]}
      timeOff={[]}
      today={today}
      forApprover={view !== "mine"}
      extra={() => ({ ...madeUp(person, year, view), ...extra })}
    />
  );
}

export function Months({
  page: { person, set },
  bounds,
}: {
  page: Page;
  bounds: { start: string; end: string };
}) {
  return (
    <YearCalendar
      bounds={bounds}
      today={today}
      calendar={calendar}
      employed={{ startDate: person.start, leavingDate: null }}
      timeOff={person.timeOff.map((off) => ({
        id: off.id,
        typeName: "Annual leave",
        state: off.state,
        firstDay: off.first,
        lastDay: off.last,
        startsAfternoon: false,
        endsMorning: false,
        colour: 0,
      }))}
      onPickDay={() => set({ book: "1" })}
    />
  );
}

export function Ask({ page }: { page: Page }) {
  return (
    <Button size="sm" onClick={() => page.set({ book: "1" })}>
      {page.view === "mine" ? "Request time off" : "Record time off"}
    </Button>
  );
}

/** What a request takes of each Leave year it has days in. */
export interface Taking {
  year: Year;
  days: number;
}
export function Booking({
  page,
  children,
}: {
  page: Page;
  children: (taking: Taking[]) => ReactNode;
}) {
  const { person, years, view, booking, set } = page;
  const [draft, setDraft] = useState({
    firstDay: person.asks[0],
    lastDay: person.asks[1],
  });
  return (
    <Dialog
      open={booking}
      onOpenChange={(open) => !open && set({ book: undefined })}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {view === "mine" ? "Request time off" : "Record time off"}
          </DialogTitle>
          <DialogDescription>
            Pick a Type and the days: the form says what they count and what
            happens next.
          </DialogDescription>
        </DialogHeader>
        <TimeOffForm
          types={[
            {
              id: "annual",
              name: "Annual leave",
              family: "leave",
              approval: true,
              backdating: "unlimited",
              unit: "days",
              colour: 0,
            },
          ]}
          calendar={calendar}
          today={today}
          balances={years.map(({ balance }) => balance)}
          employed={{ startDate: person.start, leavingDate: null }}
          draft={draft}
          onDraftChange={setDraft}
          onDone={() => set({ book: undefined })}
          onCancel={() => set({ book: undefined })}
          {...(view === "mine" ? {} : { recordingFor: person.name })}
          leavesSlot={(counted) =>
            children(
              years
                .map((year) => ({
                  year,
                  days: counted
                    .filter(
                      ({ date }) => date >= year.start && date <= year.end,
                    )
                    .reduce((n, { amount }) => n + amount, 0),
                }))
                .filter(({ days }) => days > 0),
            )
          }
        />
      </DialogContent>
    </Dialog>
  );
}

export function TeamList({
  page: { person: chosen, view, set },
  line,
}: {
  page: Page;
  /** What a variant adds to a Worker's row. */
  line?: (person: Person) => ReactNode;
}) {
  return (
    <section
      aria-label="Team"
      className="flex w-80 shrink-0 flex-col gap-1 border-r pr-6"
    >
      {people.map((person) => (
        <button
          key={person.key}
          type="button"
          onClick={() =>
            set({ view: "worker", who: person.key, from: undefined })
          }
          className={cn(
            "flex items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-muted",
            view === "worker" && person.key === chosen.key && "bg-muted",
          )}
        >
          <Flag country={person.country} className="h-4 w-auto shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium">{person.name}</span>
            <span className="truncate text-sm text-muted-foreground">
              {person.role}
            </span>
            {line?.(person)}
          </span>
          {person.timeOff.some(({ state }) => state === "requested") && (
            <span className="rounded-full bg-amber-500 px-1.5 text-xs text-white">
              1 to decide
            </span>
          )}
        </button>
      ))}
    </section>
  );
}
export function WorkerHeading({ person }: { person: Person }) {
  return (
    <div className="flex items-center gap-3">
      <Flag country={person.country} className="h-5 w-auto" />
      <div>
        <h1 className="text-lg font-semibold">{person.name}</h1>
        <p className="text-sm text-muted-foreground">{person.role}</p>
      </div>
    </div>
  );
}
export const NoOneChosen = () => (
  <p className="text-sm text-muted-foreground">
    Who’s off this week and next, as today.
  </p>
);
