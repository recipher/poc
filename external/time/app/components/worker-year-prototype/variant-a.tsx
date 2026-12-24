/** PROTOTYPE A: today's page, with dates for the year's name and a line on the card. */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";

import { shortDayText } from "../../lib/days";
import {
  after,
  days,
  nextRise,
  serviceOn,
  serviceText,
  type Year,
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

/** The line under a card: the service behind the Allowance, and the next rise. */
function CardLine({
  page: { person, years },
  year,
}: {
  page: Page;
  year: Year;
}) {
  const rise = nextRise(years, year);
  const none = year.balance.entitlement.days === 0;
  const next = after(years, year);
  if (none && next)
    return (
      <p className="font-medium">
        {days(next.balance.entitlement.days)} from {shortDayText(next.start)}
      </p>
    );
  if (person.steps.length === 0) return null;
  return (
    <p>
      {year.step
        ? `${days(year.allowance)} at ${serviceText(year.step.months)}`
        : `${serviceText(serviceOn(person, year.end)).replace(/^./, (c) => c.toUpperCase())} by the end`}
      {rise && (
        <span className="text-muted-foreground">
          {" "}
          · {days(rise.allowance)} from {shortDayText(rise.start)}
        </span>
      )}
    </p>
  );
}

function YearPage({ page }: { page: Page }) {
  const { person, years, named, view, go } = page;
  const before = years[years.indexOf(named[0]!) - 1];
  const next = after(years, named.at(-1)!);
  return (
    <>
      <nav aria-label="Leave years" className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Previous Leave year"
          disabled={!before}
          onClick={() => before && go(before)}
        >
          <ChevronLeftIcon className="size-4" />
        </Button>
        <span className="min-w-56 text-center font-medium tabular-nums">
          {span({ start: named[0]!.start, end: named.at(-1)!.end })}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Next Leave year"
          disabled={!next}
          onClick={() => next && go(next)}
        >
          <ChevronRightIcon className="size-4" />
        </Button>
        {"offset" in person.leaveYear && (
          <span className="ml-2 text-sm text-muted-foreground">
            {whose(view)} Leave year goes by{" "}
            {view === "mine" ? "your" : "their"} Start date,{" "}
            {shortDayText(person.start)}
          </span>
        )}
      </nav>
      {named.map((year) => (
        <section key={year.id} className="flex flex-col gap-4">
          {named.length > 1 && (
            <div>
              <h2 className="font-medium">Leave year {span(year)}</h2>
              {year.cutFrom && (
                <p className="text-sm text-muted-foreground">{cutText(year)}</p>
              )}
            </div>
          )}
          <Cards
            page={page}
            year={year}
            extra={{
              under: <CardLine page={page} year={year} />,
              headline:
                year.balance.entitlement.days === 0 && year.balance.left === 0
                  ? "None yet"
                  : undefined,
            }}
          />
          <Months page={page} bounds={year} />
        </section>
      ))}
    </>
  );
}

export function VariantA({ page }: { page: Page }) {
  const { person, years, view } = page;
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
        {(taking) =>
          taking.map(({ year, days: asked }) => {
            const left = year.balance.left - asked;
            const next = after(years, year);
            return (
              <div key={year.id} className="text-muted-foreground">
                <p>
                  {year.balance.entitlement.days === 0
                    ? `No Annual leave until ${shortDayText(next!.start)}, when ${days(next!.balance.entitlement.days)} are ${view === "mine" ? "yours" : "theirs"}.`
                    : `${left < 0 ? `Leaves Annual leave ${days(-left)} over` : `Leaves ${days(left)} of Annual leave`} in the Leave year ${span(year)}.`}
                </p>
                {year.step && year.toCome && (
                  <p>
                    That Leave year has {days(year.allowance)} throughout, for
                    the {serviceText(year.step.months)} reached on{" "}
                    {shortDayText(year.step.on)}.
                  </p>
                )}
              </div>
            );
          })
        }
      </Booking>
    </>
  );
}
