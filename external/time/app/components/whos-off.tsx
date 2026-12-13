import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";
import { Link } from "react-router";

import { weekdayShortText } from "../lib/days";
import { stateNames } from "../lib/time-off";
import { typeColour } from "../lib/type-colours";
import type { OffToday, ShownDayOff, WhosOff } from "../lib/whos-off";

/** "Off today" on a Worker's row in Team's list, in their Type's colour. */
export function OffTodayMark({ off }: { off: OffToday }) {
  return (
    <span
      title={off.typeName}
      className="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
    >
      <span
        aria-hidden
        className={cn("size-2 rounded-full", typeColour(off.colour).solid)}
      />
      Off today
    </span>
  );
}

/** A Worker off on a day, linking to their page in Team. */
function OffLine({ off, search }: { off: ShownDayOff; search: string }) {
  const requested = off.state === "requested";
  const colour = typeColour(off.colour);
  const half =
    off.half === "morning" ? " am" : off.half === "afternoon" ? " pm" : "";
  const label = `${off.workerName}: ${off.typeName} (${stateNames[off.state]})${
    off.half ? `, ${off.half}` : ""
  }`;
  return (
    <li className="min-w-0">
      <Link
        to={{ pathname: `/team/${off.workerId}`, search }}
        aria-label={label}
        title={label}
        className={cn(
          "flex min-w-0 items-center gap-1.5 text-xs hover:underline",
          requested && "text-muted-foreground italic",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full",
            requested ? cn(colour.pale, "border border-dashed") : colour.solid,
          )}
        />
        <span className="truncate">
          {off.workerName}
          {half}
          {requested && " ?"}
        </span>
      </Link>
    </li>
  );
}

/** One week, Monday to Friday, a column a day. */
function Week({
  title,
  days,
  today,
  search,
}: {
  title: string;
  days: WhosOff["weeks"][number];
  today: string;
  search: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{title}</h3>
      <div className="grid grid-cols-1 gap-4 @xl:grid-cols-5">
        {days.map(({ date, off }) => {
          const text = weekdayShortText(date);
          return (
            <div key={date} className="flex min-w-0 flex-col gap-1.5">
              <h4
                aria-current={date === today ? "date" : undefined}
                className={cn(
                  "border-b pb-1 text-sm font-medium",
                  date === today && "border-primary text-primary",
                )}
              >
                {text}
              </h4>
              <ul aria-label={text} className="flex flex-col gap-1">
                {off.length === 0 ? (
                  <li className="text-xs text-muted-foreground">
                    Everyone’s in
                  </li>
                ) : (
                  off.map((one) => (
                    <OffLine
                      key={`${one.workerId}:${one.half}`}
                      off={one}
                      search={search}
                    />
                  ))
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Each week's heading, in `WhosOff`'s order. */
const weekTitles = [
  "Last week",
  "This week",
  "Next week",
  "The week after next",
];

/**
 * Last week to the week after next, Monday to Friday, day by day: who's
 * off, each name opening their page in Team with Team's `search`,
 * Requested in italic with a "?".
 */
export function WhosOffWeeks({
  whosOff,
  search,
}: {
  whosOff: WhosOff;
  search: string;
}) {
  return (
    <div className="@container flex flex-col gap-6">
      {whosOff.weeks.map((days, index) => (
        <Week
          key={days[0]!.date}
          title={weekTitles[index]!}
          days={days}
          today={whosOff.today}
          search={search}
        />
      ))}
      <p className="text-sm text-muted-foreground">
        Italic with a “?” is Requested.
      </p>
    </div>
  );
}

/** Upcoming time off, as a region of its own beside Team's list. */
export function WhosOffRegion(props: { whosOff: WhosOff; search: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-lg font-semibold">
        Upcoming time off
      </h2>
      <WhosOffWeeks {...props} />
    </section>
  );
}

/**
 * Upcoming time off folded into a closed disclosure, for above Team's
 * list below `md`, its summary saying how many are off.
 */
export function WhosOffFolded({
  whosOff,
  search,
  className,
}: {
  whosOff: WhosOff;
  search: string;
  className?: string;
}) {
  const id = useId();
  return (
    <details
      aria-labelledby={id}
      className={cn("rounded-md border px-3 py-2", className)}
    >
      <summary id={id} className="cursor-pointer text-sm font-medium">
        Upcoming time off ·{" "}
        {whosOff.workers === 0 ? "nobody off" : `${whosOff.workers} off`}
      </summary>
      <div className="pt-3">
        <WhosOffWeeks whosOff={whosOff} search={search} />
      </div>
    </details>
  );
}
