import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Link, useFetcher } from "react-router";

import type { SaveDayFormResult } from "../data/timesheet-actions.server";
import type {
  CorrectionOfDay,
  TimeOffOnDay,
  TimesheetDay,
} from "../data/timesheet.server";
import {
  addDays,
  dayMonthText,
  shortDayText,
  weekdayShortText,
} from "../lib/days";
import {
  breaksOf,
  durationText,
  isClockTime,
  isCorrection,
  recordText,
  type Stretch,
  stretchText,
  totalWorked,
} from "../lib/timesheet";

/** Today on the device's own clock, as an ISO date. */
function deviceToday() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Nothing to subscribe to: the day is read afresh on each render. */
const unchanging = () => () => {};

/**
 * Today on the device's own clock (ADR 0077), which decides which days the
 * Week sheet lets its User open: the server's `fallback` while it renders
 * and hydrates, so the first render matches the server's.
 */
const useDeviceToday = (fallback: string) =>
  useSyncExternalStore(unchanging, deviceToday, () => fallback);

/** Time off on a day as its row tags it: "Annual leave, morning off (requested)". */
const timeOffText = ({ typeName, half, state }: TimeOffOnDay) =>
  `${typeName}${half ? `, ${half} off` : ""}${
    state === "requested" ? " (requested)" : ""
  }`;

/** A Break, or two Stretches that overlap, as a row says it. */
const breakText = (gap: number | "overlaps") =>
  gap === "overlaps" ? "overlaps" : `${durationText(gap)} break`;

/** The Stretches of an open row, as its fields hold them. */
type Draft = { stretches: Stretch[]; notWorked: boolean };

const emptyStretch: Stretch = { start: "", end: "" };

/**
 * A Worker's Week sheet (ADR 0077): a row per day of the week from
 * `monday`, moved a week back or forward with the arrows (`weekHref`),
 * each day's Stretches read-only, with the Breaks between them, its Time
 * off, Holiday or Closure, its total, and the week's total under them.
 * Non-Working days are greyed. When `writable`, clicking a day within the
 * Worker's employment and no later than the device's today opens it, one
 * at a time, into pairs of time fields with + Stretch, Not worked, Cancel
 * and Save, which saves it to the route's action. A day already recorded,
 * opened from 12:00 UTC the day after by `now` (the server's, else the
 * device's), is a Correction (ADR 0080): its row says so, shows what the
 * day says, and asks why. A Corrected day is marked Changed, its
 * Corrections, what it said before each and why, on hover.
 */
export function WeekSheet({
  days,
  monday,
  today,
  now,
  writable,
  weekHref,
}: {
  days: TimesheetDay[];
  monday: string;
  today: string;
  now?: string;
  writable: boolean;
  weekHref: (monday: string) => string;
}) {
  const todayHere = useDeviceToday(today);
  const [opened, setOpened] = useState<string | null>(null);
  const sunday = addDays(monday, 6);
  const openable = (day: TimesheetDay) =>
    writable && day.employed && day.date <= todayHere;
  const total = totalWorked(days.flatMap(({ stretches }) => stretches));

  return (
    <TooltipProvider>
      <section
        aria-label="Week sheet"
        data-today={todayHere}
        className="flex flex-col gap-3"
      >
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon">
            <Link
              to={weekHref(addDays(monday, -7))}
              aria-label="Previous week"
              preventScrollReset
            >
              <ChevronLeftIcon className="size-5" />
            </Link>
          </Button>
          <h2 className="text-base font-medium">
            {dayMonthText(monday)} – {shortDayText(sunday)}
          </h2>
          <Button asChild variant="ghost" size="icon">
            <Link
              to={weekHref(addDays(monday, 7))}
              aria-label="Next week"
              preventScrollReset
            >
              <ChevronRightIcon className="size-5" />
            </Link>
          </Button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th scope="col" className="w-28 py-2 font-medium">
                Day
              </th>
              <th scope="col" className="py-2 font-medium">
                Worked
              </th>
              <th scope="col" className="w-20 py-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) =>
              day.date === opened ? (
                <OpenRow
                  key={day.date}
                  day={day}
                  now={now}
                  onClose={() => setOpened(null)}
                />
              ) : (
                <DayRow
                  key={day.date}
                  day={day}
                  onOpen={openable(day) ? () => setOpened(day.date) : undefined}
                />
              ),
            )}
          </tbody>
          <tfoot>
            <tr className="border-t">
              <th scope="row" className="py-2 text-left font-medium">
                Total
              </th>
              <td />
              <td className="py-2 text-right font-medium">
                {durationText(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </TooltipProvider>
  );
}

/** Who made a Correction, and when, as its hover says: "Ana Pérez, 2 Jun". */
const correctedByText = ({ by, at }: CorrectionOfDay) =>
  `${by.name}, ${dayMonthText(at.slice(0, 10))}`;

/**
 * A Corrected day's Changed marker: hovered or focused, each Correction,
 * the latest first, what the day said before it, why, and who made it.
 */
function ChangedMarker({ corrections }: { corrections: CorrectionOfDay[] }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(event) => event.stopPropagation()}
          className="rounded-sm border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
        >
          Changed
        </button>
      </TooltipTrigger>
      <TooltipContent colour="plain">
        <ul className="flex flex-col gap-1.5">
          {corrections.map((correction) => (
            <li key={correction.at} className="flex flex-col">
              <span>Was {recordText(correction.before)}</span>
              <span className="text-foreground">“{correction.reason}”</span>
              <span>{correctedByText(correction)}</span>
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

/** What else is on a day: its Holiday or Closure, and its Time off. */
function DayTags({ day }: { day: TimesheetDay }) {
  const tags = [
    ...(day.day.kind === "holiday" ? [day.day.name] : []),
    ...(day.day.kind === "closure" ? [day.day.name ?? "Closed"] : []),
    ...day.timeOff.map(timeOffText),
  ];
  return tags.map((tag) => (
    <span
      key={tag}
      className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
    >
      {tag}
    </span>
  ));
}

/** A day's row, read-only: clicking it opens it when `onOpen` is given. */
function DayRow({
  day,
  onOpen,
}: {
  day: TimesheetDay;
  onOpen: (() => void) | undefined;
}) {
  const working = day.day.kind === "working";
  const breaks = breaksOf(day.stretches);
  return (
    <tr
      data-working={working}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (onOpen && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onOpen();
        }
      }}
      tabIndex={onOpen ? 0 : undefined}
      className={cn(
        "border-t align-top",
        !working && "bg-muted/50 text-muted-foreground",
        onOpen && "cursor-pointer hover:bg-accent",
      )}
    >
      <th scope="row" className="py-2 text-left font-medium">
        {weekdayShortText(day.date)}
      </th>
      <td className="py-2">
        <div className="flex flex-wrap items-center gap-2">
          {day.stretches.map((stretch, i) => (
            <span key={`${stretch.start}-${stretch.end}`} className="contents">
              <span className="tabular-nums">{stretchText(stretch)}</span>
              {i < breaks.length && (
                <span className="text-xs text-muted-foreground">
                  {breakText(breaks[i]!)}
                </span>
              )}
            </span>
          ))}
          {day.notWorked && <span>Not worked</span>}
          {day.changed && <ChangedMarker corrections={day.corrections} />}
          <DayTags day={day} />
        </div>
      </td>
      <td className="py-2 text-right tabular-nums">
        {day.stretches.length > 0 && durationText(totalWorked(day.stretches))}
      </td>
    </tr>
  );
}

/**
 * A day's row opened into its fields: a pair of time fields per Stretch,
 * each with a remove, + Stretch, Not worked, Cancel and Save. The Breaks
 * between the Stretches filled in show as they're typed, and "overlaps"
 * where two do. Saved, it closes; refused, it says why and stays open.
 * A Correction says what the day says now and asks why, as does a save
 * the server refuses for want of a reason.
 */
function OpenRow({
  day,
  now,
  onClose,
}: {
  day: TimesheetDay;
  now: string | undefined;
  onClose: () => void;
}) {
  const fetcher = useFetcher<SaveDayFormResult>();
  const [draft, setDraft] = useState<Draft>({
    stretches: day.stretches.length > 0 ? day.stretches : [emptyStretch],
    notWorked: day.notWorked,
  });
  const answer = fetcher.state === "idle" ? fetcher.data : undefined;
  const [correction] = useState(() =>
    isCorrection(day.date, day, now ? new Date(now) : new Date()),
  );
  const askWhy =
    correction || (answer?.ok === false && answer.failure === "reasonNeeded");
  useEffect(() => {
    if (answer?.ok) onClose();
  }, [answer, onClose]);
  const filled = draft.stretches.filter(
    ({ start, end }) => isClockTime(start) && isClockTime(end),
  );
  const breaks = breaksOf(filled);
  const setStretch = (index: number, changed: Partial<Stretch>) =>
    setDraft(({ stretches }) => ({
      notWorked: false,
      stretches: stretches.map((stretch, i) =>
        i === index ? { ...stretch, ...changed } : stretch,
      ),
    }));

  return (
    <tr className="border-t bg-accent/40 align-top">
      <th scope="row" className="py-2 text-left font-medium">
        {weekdayShortText(day.date)}
      </th>
      <td className="py-2" colSpan={2}>
        <fetcher.Form method="post" className="flex flex-col gap-2">
          <input type="hidden" name="date" value={day.date} />
          <input type="hidden" name="version" value={day.version} />
          <input
            type="hidden"
            name="notWorked"
            value={String(draft.notWorked)}
          />
          <DayTags day={day} />
          {askWhy && (
            <p className="text-sm">
              <span className="font-medium">Changing a recorded day</span>. It
              says {recordText(day)}.
            </p>
          )}
          {draft.notWorked ? (
            <p>Not worked</p>
          ) : (
            draft.stretches.map((stretch, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  type="time"
                  name="start"
                  aria-label="Start"
                  value={stretch.start}
                  onChange={(event) =>
                    setStretch(i, { start: event.target.value })
                  }
                  className="w-32"
                />
                <span aria-hidden>–</span>
                <Input
                  type="time"
                  name="end"
                  aria-label="End"
                  value={stretch.end}
                  onChange={(event) =>
                    setStretch(i, { end: event.target.value })
                  }
                  className="w-32"
                />
                {isClockTime(stretch.start) &&
                  isClockTime(stretch.end) &&
                  stretch.end <= stretch.start && (
                    <span className="text-xs text-muted-foreground">(+1)</span>
                  )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove stretch"
                  onClick={() =>
                    setDraft(({ stretches }) => ({
                      notWorked: false,
                      stretches: stretches.filter((_, other) => other !== i),
                    }))
                  }
                >
                  <XMarkIcon className="size-4" />
                </Button>
              </div>
            ))
          )}
          {breaks.length > 0 && (
            <p className="flex gap-2 text-xs text-muted-foreground">
              {breaks.map((gap, i) => (
                <span
                  key={i}
                  className={cn(gap === "overlaps" && "text-destructive")}
                >
                  {breakText(gap)}
                </span>
              ))}
            </p>
          )}
          {askWhy && (
            <label className="flex flex-col gap-1 text-sm">
              Why
              <Textarea name="reason" className="max-w-md" rows={2} />
            </label>
          )}
          {answer && !answer.ok && (
            <p role="alert" className="text-sm text-destructive">
              {answer.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setDraft(({ stretches }) => ({
                  notWorked: false,
                  stretches: [...stretches, emptyStretch],
                }))
              }
            >
              + Stretch
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={draft.notWorked}
              onClick={() =>
                setDraft(({ notWorked }) => ({
                  notWorked: !notWorked,
                  stretches: [emptyStretch],
                }))
              }
            >
              Not worked
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={fetcher.state !== "idle"}>
              Save
            </Button>
          </div>
        </fetcher.Form>
      </td>
    </tr>
  );
}
