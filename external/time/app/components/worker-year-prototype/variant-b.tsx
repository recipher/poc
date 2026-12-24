/** PROTOTYPE B: Leave years as a band to walk along, and the team's bands together. */
import { cn } from "@poc/ui/lib/utils";

import {
  dayMonthText,
  isoFrom,
  monthText,
  partsOf,
  shortDayText,
} from "../../lib/days";
import {
  along,
  current,
  days,
  lengthText,
  people,
  today,
  type Year,
  yearsOf,
} from "./model";
import { cutText, type Page, span, they } from "./page";
import { Ask, Booking, Cards, Months, TeamList, WorkerHeading } from "./shared";

/** Four Leave years end to end, each as wide as it is long, with today and each Step. */
function Band({ page }: { page: Page }) {
  const { person, years, named, go } = page;
  const first = Math.max(
    0,
    Math.min(years.indexOf(named[0]!), years.indexOf(current(years))) - 1,
  );
  const shown = years.slice(first, first + 4);
  const from = shown[0]!.start;
  const to = shown.at(-1)!.end;
  const at = (date: string) => `${along(date, from, to) * 100}%`;
  const marks = [
    { on: person.start, text: "Start date", strong: true },
    ...person.steps.map(({ months }) => {
      const step = shown.find((year) => year.step?.months === months)?.step;
      return { on: step?.on ?? "", text: lengthText(months), strong: false };
    }),
    { on: today, text: "Today", strong: true },
  ].filter(({ on }) => on >= from && on <= to);
  return (
    <nav aria-label="Leave years" className="flex flex-col gap-1">
      <ol className="flex h-14 gap-0.5">
        {shown.map((year) => {
          const on = named.includes(year);
          return (
            <li
              key={year.id}
              style={{
                width: `${(along(year.end, from, to) - along(year.start, from, to)) * 100}%`,
              }}
            >
              <button
                type="button"
                aria-current={on ? "true" : undefined}
                title={span(year)}
                onClick={() => go(year)}
                className={cn(
                  "flex size-full flex-col justify-center overflow-hidden rounded-md px-2 text-left whitespace-nowrap",
                  on
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted hover:bg-muted/70",
                )}
              >
                <span className="text-sm font-semibold">
                  {along(year.end, from, to) - along(year.start, from, to) > 0.1
                    ? days(year.balance.entitlement.days)
                    : year.balance.entitlement.days}
                </span>
                <span className="text-xs opacity-80">
                  {along(year.end, from, to) - along(year.start, from, to) > 0.1
                    ? `from ${shortDayText(year.start)}`
                    : dayMonthText(year.start)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <ul className="relative h-9 text-[11px]">
        {marks.map(({ on, text, strong }) => (
          <li
            key={text}
            style={{ left: at(on) }}
            className={cn(
              "absolute border-l pl-1 leading-tight whitespace-nowrap",
              text === "Today" ? "top-4 border-primary" : "top-0",
              strong ? "font-medium" : "text-muted-foreground",
            )}
          >
            {strong ? text : `${text} · ${dayMonthText(on)}`}
          </li>
        ))}
      </ul>
    </nav>
  );
}

function YearPage({ page }: { page: Page }) {
  const { named, years } = page;
  return (
    <>
      <Band page={page} />
      <div className="flex flex-wrap gap-10">
        {named.map((year) => (
          <div key={year.id} className="max-w-sm">
            <Cards page={page} year={year} />
            {year.cutFrom && (
              <p className="px-1 text-xs text-muted-foreground">
                {cutText(year)}
              </p>
            )}
            {year.balance.entitlement.days === 0 && (
              <p className="px-1 text-xs text-muted-foreground">
                Nothing is earned in the Waiting period. The next Leave year,
                from {shortDayText(years[years.indexOf(year) + 1]!.start)}, has{" "}
                {days(years[years.indexOf(year) + 1]!.balance.entitlement.days)}
                .
              </p>
            )}
          </div>
        ))}
      </div>
      <Months
        page={page}
        bounds={{ start: named[0]!.start, end: named.at(-1)!.end }}
      />
    </>
  );
}

/** Everyone's Leave years against the same months. */
function TeamBands({ page }: { page: Page }) {
  const { year: y, month: m } = partsOf(today);
  const from = isoFrom(y, m - 3, 1);
  const to = isoFrom(y, m + 12, 0);
  const months = Array.from({ length: 15 }, (_, i) => isoFrom(y, m - 3 + i, 1));
  const clip = (date: string) =>
    Math.min(1, Math.max(0, along(date, from, to)));
  return (
    <section aria-label="Leave years" className="flex flex-col gap-3">
      <h2 className="font-medium">When their Leave years turn</h2>
      <div className="relative flex flex-col gap-3">
        <div className="ml-32 flex text-[11px] text-muted-foreground">
          {months.map((month) => (
            <span key={month} className="flex-1 border-l pl-1">
              {monthText(month).slice(0, 3)}
            </span>
          ))}
        </div>
        {people.map((person) => (
          <div key={person.key} className="flex items-center">
            <button
              type="button"
              className="w-32 truncate text-left text-sm font-medium hover:underline"
              onClick={() =>
                page.set({ view: "worker", who: person.key, from: undefined })
              }
            >
              {person.name}
            </button>
            <div className="relative h-9 flex-1">
              {yearsOf(person)
                .filter(({ start, end }) => end >= from && start <= to)
                .map((year: Year) => (
                  <span
                    key={year.id}
                    title={span(year)}
                    className={cn(
                      "absolute inset-y-0 overflow-hidden rounded border-2 border-background px-1.5 text-xs whitespace-nowrap",
                      year.start <= today && year.end >= today
                        ? "bg-primary/20"
                        : "bg-muted",
                    )}
                    style={{
                      left: `${clip(year.start) * 100}%`,
                      width: `${(clip(year.end) - clip(year.start)) * 100}%`,
                    }}
                  >
                    <strong>{year.balance.left}</strong> of{" "}
                    {year.balance.entitlement.days} left
                    <br />
                    {year.end <= to && `to ${dayMonthText(year.end)}`}
                  </span>
                ))}
              <span
                className="absolute inset-y-0 w-0.5 bg-foreground"
                style={{ left: `${clip(today) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function VariantB({ page }: { page: Page }) {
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
          <TeamList page={page} />
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {view === "team" ? (
              <TeamBands page={page} />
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
          <div className="mt-1 flex gap-1">
            {taking.map(({ year, days: asked }, index) => {
              const has = year.balance.entitlement.days;
              const left = year.balance.left - asked;
              const width = (n: number) => `${has ? (n / has) * 100 : 0}%`;
              return (
                <div
                  key={year.id}
                  className="flex min-w-0 flex-1 flex-col gap-1 rounded-md border p-2 text-xs"
                >
                  <p className="font-medium">
                    {index === 0 && taking.length > 1
                      ? `To ${shortDayText(year.end)}`
                      : `From ${shortDayText(year.start)}`}
                  </p>
                  <span className="flex h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className="bg-muted-foreground/50"
                      style={{ width: width(has - year.balance.left) }}
                    />
                    <span
                      className="bg-primary"
                      style={{ width: width(asked) }}
                    />
                  </span>
                  <p>
                    {days(asked)} of this ·{" "}
                    {left < 0 ? `${days(-left)} over` : `${days(left)} left`} of{" "}
                    {has}
                  </p>
                  {has === 0 && <p>Nothing is earned in the Waiting period.</p>}
                  {year.toCome && year.step && (
                    <p className="text-muted-foreground">
                      {has} all year: {they(view)} reach{" "}
                      {lengthText(year.step.months)} on{" "}
                      {dayMonthText(year.step.on)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Booking>
    </>
  );
}
