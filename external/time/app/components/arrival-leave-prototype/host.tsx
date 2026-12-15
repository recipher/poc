/** PROTOTYPE, throwaway (#803): My time off's page, or a Worker's in Team. */
import { useState } from "react";

import { type ShownBalance, BalancesStrip } from "../balances-strip";
import { CalendarKey, YearCalendar } from "../year-calendar";
import { arrivalTypes, calendar, standing, typeOf, worker } from "./model";
import { useStore } from "./store";

const bounds = { start: "2027-01-01", end: "2027-12-31" };
const annual = {
  type: { id: "annual", name: "Annual leave", family: "leave" },
  year: 2027,
  bounds,
  entitlement: { allowance: 25, days: 25 },
  taken: 0,
  booked: 5,
  awaiting: 0,
  left: 20,
  colour: 0,
} as unknown as ShownBalance;

export function HostPage({
  approver,
  action,
  cards,
  children,
}: {
  approver: boolean;
  action?: React.ReactNode;
  /** More `li`s beside the Balance cards. */
  cards?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { leave, today } = useStore();
  const [opened, setOpened] = useState<string>();
  const one = leave.find((l) => l.id === opened);
  return (
    <main className="flex flex-col gap-6 p-6 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">
            {approver ? worker : "My time off"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Leave year 1 Jan 2027 – 31 Dec 2027
          </p>
        </div>
        {action}
      </header>
      <div className="flex flex-wrap gap-x-10 gap-y-4">
        <BalancesStrip balances={[annual]} today={today} />
        {cards && <ul className="contents">{cards}</ul>}
      </div>
      {children}
      <YearCalendar
        bounds={bounds}
        today={today}
        calendar={calendar}
        timeOff={leave.filter(standing).map((l) => ({
          ...l,
          typeName: typeOf(l.typeId).name,
          colour: typeOf(l.typeId).colour,
          startsAfternoon: false,
          endsMorning: false,
        }))}
        onPickDay={(_, held) => setOpened(held)}
      />
      {one && (
        <p className="text-sm text-muted-foreground">
          (Opens {typeOf(one.typeId).name} in its dialog, as today.)
        </p>
      )}
      <CalendarKey
        types={[
          { id: "annual", name: "Annual leave", colour: 0 },
          ...arrivalTypes,
        ]}
      />
    </main>
  );
}
