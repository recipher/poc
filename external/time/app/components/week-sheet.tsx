import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import { DocumentDuplicateIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  TimePicker,
  TimePickerContent,
  TimePickerInput,
} from "@poc/ui/components/time-picker";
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

import type {
  CopyLastWeekFormResult,
  SaveDayFormResult,
} from "../data/timesheet-actions.server";
import type { CorrectionOfDay, TimesheetDay } from "../data/timesheet.server";
import {
  addDays,
  dayMonthText,
  monthText,
  shortDayText,
  weekdayShortText,
} from "../lib/days";
import {
  breaksOf,
  durationText,
  isClockTime,
  isCorrection,
  type Period,
  periodMoved,
  periodSwitched,
  recordText,
  type Stretch,
  stretchText,
  totalWorked,
} from "../lib/timesheet";
import { timeOffText } from "../lib/timesheet-export";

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

/** A Break, or two Stretches that overlap, as a row says it. */
const breakText = (gap: number | "overlaps") =>
  gap === "overlaps" ? "overlaps" : `${durationText(gap)} break`;

/** The Stretches of an open row, as its fields hold them. */
type Draft = { stretches: Stretch[]; notWorked: boolean };

const emptyStretch: Stretch = { start: "", end: "" };

/** Whether a day holds no record: no Stretches, and not Not worked. */
const isEmpty = (day: TimesheetDay) =>
  day.stretches.length === 0 && !day.notWorked;

/**
 * Whether Time off holds all of a day: an all-day piece, or both its
 * halves, so it needs no record (ADR 0076) and offers no Same as.
 */
const takenOff = (day: TimesheetDay) => {
  const halves = new Set(day.timeOff.map((piece) => piece.half));
  return halves.has(null) || (halves.has("morning") && halves.has("afternoon"));
};

/**
 * The day Same as <day> copies onto each of `days`: the latest one before
 * it that's recorded, among `days`.
 */
function sameAsSources(days: TimesheetDay[]) {
  const sources = new Map<string, string>();
  let latest: string | undefined;
  for (const day of days) {
    if (latest) sources.set(day.date, latest);
    if (!isEmpty(day)) latest = day.date;
  }
  return sources;
}

/** "Filled 2 days.", or that Copy last week found none. */
const filledText = (filled: number) =>
  filled === 0
    ? "No empty days to fill from last week."
    : `Filled ${filled} ${filled === 1 ? "day" : "days"}.`;

/**
 * A Worker's Week sheet (ADR 0077): a row per day of the `period`, a Week
 * from Monday or a Month, switched between and moved back or forward a
 * week or a month with the arrows (`periodHref`), each day's Stretches
 * read-only, with the Breaks between them, its Time off, Holiday or
 * Closure, its total, its Expected greyed beside it, and the period's
 * totals of both under them. Non-Working days are greyed. Worked and
 * Expected are never compared: no difference, colour or balance. When `writable`, clicking a day within the Worker's
 * employment and no later than the device's today opens it, one at a time,
 * into pairs of time pickers, typed or picked, with + Stretch, Not worked, Cancel and Save,
 * which saves it to the route's action. Such a Working day left empty,
 * and not all taken by Time off, offers Same as <day>, the latest recorded day before it, and a Week
 * offers Copy last week into empty days: each saves the days it fills as
 * the route's action does, Correction rules and all. A day already
 * recorded, opened from 12:00 UTC the day after by `now` (the server's,
 * else the device's), is a Correction (ADR 0080): its row says so, shows
 * what the day says, and asks why. A Corrected day is marked Changed, its
 * Corrections, what it said before each and why, on hover.
 */
export function WeekSheet({
  days,
  period,
  today,
  now,
  writable,
  periodHref,
}: {
  days: TimesheetDay[];
  period: Period;
  today: string;
  now?: string;
  writable: boolean;
  periodHref: (period: Period) => string;
}) {
  const todayHere = useDeviceToday(today);
  const [opened, setOpened] = useState<string | null>(null);
  const openable = (day: TimesheetDay) =>
    writable && day.employed && day.date <= todayHere;
  const total = totalWorked(days.flatMap(({ stretches }) => stretches));
  const expected = days.reduce((sum, day) => sum + (day.expected ?? 0), 0);
  const sources = sameAsSources(days);
  const unit = period.view;

  return (
    <TooltipProvider>
      <section
        aria-label="Week sheet"
        data-today={todayHere}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="icon">
            <Link
              to={periodHref(periodMoved(period, -1))}
              aria-label={`Previous ${unit}`}
              preventScrollReset
            >
              <ChevronLeftIcon className="size-5" />
            </Link>
          </Button>
          <h2 className="text-base font-medium">
            {period.view === "week"
              ? `${dayMonthText(period.monday)} – ${shortDayText(addDays(period.monday, 6))}`
              : monthText(`${period.month}-01`)}
          </h2>
          <Button asChild variant="ghost" size="icon">
            <Link
              to={periodHref(periodMoved(period, 1))}
              aria-label={`Next ${unit}`}
              preventScrollReset
            >
              <ChevronRightIcon className="size-5" />
            </Link>
          </Button>
          <nav
            aria-label="Week or month"
            className="flex rounded-md border p-0.5"
          >
            {(["week", "month"] as const).map((view) => (
              <Link
                key={view}
                to={
                  view === unit
                    ? periodHref(period)
                    : periodHref(periodSwitched(period))
                }
                aria-current={view === unit ? "page" : undefined}
                preventScrollReset
                className={cn(
                  "rounded-sm px-3 py-1 text-sm",
                  view === unit && "bg-accent font-medium",
                )}
              >
                {view === "week" ? "Week" : "Month"}
              </Link>
            ))}
          </nav>
          {writable && period.view === "week" && (
            <CopyLastWeek monday={period.monday} today={todayHere} />
          )}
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
              <th scope="col" className="w-24 py-2 text-right font-medium">
                Expected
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
                  sameAs={
                    openable(day) &&
                    isEmpty(day) &&
                    day.day.kind === "working" &&
                    !takenOff(day)
                      ? sources.get(day.date)
                      : undefined
                  }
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
              <td className="py-2 text-right font-medium text-muted-foreground tabular-nums">
                {durationText(expected)}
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

/**
 * Copy last week into empty days, for the week from `monday`, to the
 * device's `today`, saying what it filled.
 */
function CopyLastWeek({ monday, today }: { monday: string; today: string }) {
  const fetcher = useFetcher<CopyLastWeekFormResult>();
  const answer = fetcher.state === "idle" ? fetcher.data : undefined;
  return (
    <fetcher.Form method="post" className="ml-auto flex items-center gap-2">
      <input type="hidden" name="intent" value="copyLastWeek" />
      <input type="hidden" name="monday" value={monday} />
      <input type="hidden" name="today" value={today} />
      {answer && (
        <p
          role={answer.ok ? "status" : "alert"}
          className={cn(
            "text-sm",
            answer.ok ? "text-muted-foreground" : "text-destructive",
          )}
        >
          {answer.ok ? filledText(answer.filled.length) : answer.error}
        </p>
      )}
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={fetcher.state !== "idle"}
      >
        <DocumentDuplicateIcon className="size-4" />
        Copy last week into empty days
      </Button>
    </fetcher.Form>
  );
}

/**
 * A day's row, read-only: clicking it opens it when `onOpen` is given, and
 * with `sameAs`, it offers Same as that day, saving it so in one click.
 */
function DayRow({
  day,
  onOpen,
  sameAs,
}: {
  day: TimesheetDay;
  onOpen: (() => void) | undefined;
  sameAs: string | undefined;
}) {
  const fetcher = useFetcher<SaveDayFormResult>();
  const answer = fetcher.state === "idle" ? fetcher.data : undefined;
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
        "border-t align-middle",
        !working && "bg-muted/50 text-muted-foreground",
        onOpen && "cursor-pointer hover:bg-accent",
      )}
    >
      <th scope="row" className="py-2 text-left font-medium">
        {weekdayShortText(day.date)}
      </th>
      <td className="py-2">
        {/* At least the Same as button's height, so every day's row is as tall
            whether it shows or not. */}
        <div className="flex min-h-8 flex-wrap items-center gap-2">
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
          {sameAs && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              // First on its row, its icon lines up with the column.
              className="text-xs first:-ml-2.5"
              disabled={fetcher.state !== "idle"}
              onClick={(event) => {
                event.stopPropagation();
                void fetcher.submit(
                  { intent: "sameAs", from: sameAs, to: day.date },
                  { method: "post" },
                );
              }}
              onKeyDown={(event) => event.stopPropagation()}
            >
              <DocumentDuplicateIcon className="size-4" />
              Same as {weekdayShortText(sameAs)}
            </Button>
          )}
          {answer && !answer.ok && (
            <span role="alert" className="text-sm text-destructive">
              {answer.error}
            </span>
          )}
        </div>
      </td>
      <td className="py-2 text-right tabular-nums">
        {day.stretches.length > 0 && durationText(totalWorked(day.stretches))}
      </td>
      <td className="py-2 text-right text-muted-foreground tabular-nums">
        {day.expected !== null && durationText(day.expected)}
      </td>
    </tr>
  );
}

/**
 * A day's row opened into its fields: a pair of time pickers per Stretch,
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
      <td className="py-2" colSpan={3}>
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
                <TimePicker
                  name="start"
                  aria-label="Start"
                  value={stretch.start || null}
                  onValueChange={(value) =>
                    setStretch(i, { start: value ?? "" })
                  }
                >
                  <TimePickerInput className="w-32" />
                  <TimePickerContent />
                </TimePicker>
                <span aria-hidden>–</span>
                <TimePicker
                  name="end"
                  aria-label="End"
                  value={stretch.end || null}
                  onValueChange={(value) => setStretch(i, { end: value ?? "" })}
                >
                  <TimePickerInput className="w-32" />
                  <TimePickerContent />
                </TimePicker>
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
