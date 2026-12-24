/** PROTOTYPE C: a "Your Leave year" panel in words, every Step listed, and years picked from a list. */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";

import { shortDayText } from "../../lib/days";
import {
  addMonths,
  after,
  current,
  days,
  lengthText,
  serviceFrom,
  serviceOn,
  startsText,
  today,
  yearsOf,
} from "./model";
import { cutText, type Page, span, whose } from "./page";
import {
  Ask,
  Booking,
  Cards,
  Months,
  NoOneChosen,
  TeamList,
  WorkerHeading,
} from "./shared";

function About({ page }: { page: Page }) {
  const { person, years, year, view } = page;
  const next = after(years, year);
  const rows = [{ months: 0, amount: person.allowance }, ...person.steps].map(
    (step) => ({
      ...step,
      from: years.find(
        ({ allowance, balance }) =>
          allowance === step.amount && balance.entitlement.days > 0,
      ),
    }),
  );
  return (
    <aside className="flex w-80 shrink-0 flex-col gap-4 self-start rounded-xl border p-4 text-sm">
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">{whose(view)} Leave year</h2>
        <p>{span(year)}</p>
        <p className="text-muted-foreground">
          It starts {startsText(person)}
          {"offset" in person.leaveYear && `, ${shortDayText(person.start)}`}.
          {year.start < person.start &&
            ` This one began before ${view === "mine" ? "your" : "their"} first day.`}
        </p>
        {year.cutFrom && (
          <p className="text-muted-foreground">{cutText(year)}</p>
        )}
        {year.balance.entitlement.days === 0 && next && (
          <p className="font-medium">
            Nothing is earned in the first {person.waitingMonths} months.{" "}
            {days(next.balance.entitlement.days)} are{" "}
            {view === "mine" ? "yours" : "theirs"} on {shortDayText(next.start)}
            .
          </p>
        )}
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-medium">Length of service</h2>
        <p>
          {lengthText(serviceOn(person, today))} today
          <span className="text-muted-foreground">
            , from {shortDayText(serviceFrom(person))}
            {person.serviceDate && ", the Service date"}
          </span>
        </p>
        <table className="mt-1 w-full text-xs">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="font-normal">Service</th>
              <th className="font-normal">Annual leave</th>
              <th className="font-normal">From Leave year</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ months, amount, from }) => (
              <tr
                key={months}
                className={cn(
                  "border-t",
                  amount === year.allowance && "bg-primary/10 font-medium",
                )}
              >
                <td className="py-1">
                  {months ? lengthText(months) : "Before that"}
                </td>
                <td>{days(amount)}</td>
                <td>
                  {from
                    ? shortDayText(from.start)
                    : addMonths(serviceFrom(person), months) < person.start
                      ? "–"
                      : "later"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </aside>
  );
}

function YearPage({ page }: { page: Page }) {
  const { years, year, go } = page;
  const now = current(years);
  return (
    <div className="flex gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <Select
          value={year.id}
          onValueChange={(id) => go(years.find((one) => one.id === id)!)}
        >
          <SelectTrigger aria-label="Leave year" className="w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years
              .filter((one) => years.indexOf(one) <= years.indexOf(now) + 2)
              .map((one) => (
                <SelectItem key={one.id} value={one.id}>
                  {span(one)}
                  {one === now ? " · now" : one.cutFrom ? " · part year" : ""}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Cards page={page} year={year} />
        <Months page={page} bounds={year} />
      </div>
      <About page={page} />
    </div>
  );
}

export function VariantC({ page }: { page: Page }) {
  const { person, view } = page;
  return (
    <>
      {view === "mine" ? (
        <div className="flex flex-col gap-6">
          <div className="flex justify-end">
            <Ask page={page} />
          </div>
          <YearPage page={page} />
        </div>
      ) : (
        <div className="flex gap-6">
          <TeamList
            page={page}
            line={(one) => {
              const { balance, end } = current(yearsOf(one));
              return (
                <span className="truncate text-xs text-muted-foreground">
                  {days(balance.left)} left to {shortDayText(end)}
                </span>
              );
            }}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {view === "team" ? (
              <NoOneChosen />
            ) : (
              <>
                <div className="flex justify-between">
                  <WorkerHeading person={person} />
                  <Ask page={page} />
                </div>
                <YearPage page={page} />
              </>
            )}
          </div>
        </div>
      )}
      <Booking key={person.key} page={page}>
        {(taking) => (
          <table className="my-1 w-full text-xs">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="font-normal">Leave year</th>
                <th className="font-normal">Has</th>
                <th className="font-normal">This takes</th>
                <th className="font-normal">Leaves</th>
              </tr>
            </thead>
            <tbody>
              {taking.map(({ year, days: asked }) => {
                const left = year.balance.left - asked;
                return (
                  <tr key={year.id} className="border-t align-top">
                    <td className="py-1">{span(year)}</td>
                    <td>
                      {days(year.balance.entitlement.days)}
                      {year.toCome && year.step && (
                        <span className="block text-muted-foreground">
                          {lengthText(year.step.months)} on{" "}
                          {shortDayText(year.step.on)}
                        </span>
                      )}
                    </td>
                    <td>{days(asked)}</td>
                    <td className={cn(left < 0 && "text-destructive")}>
                      {left < 0 ? `${days(-left)} over` : days(left)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Booking>
    </>
  );
}
