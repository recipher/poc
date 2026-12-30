import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { type IsoWeekday, isoWeekdays } from "@poc/ui/lib/working-weeks";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { addDays, isoWeekdayOf, shortDayText } from "../lib/days";
import { leaveYearDatesText } from "../lib/leave-year-names";
import type { PatternEffect } from "../lib/pattern-effect";
import { patternToneOf } from "../lib/pattern-tones";
import { stateNames } from "../lib/time-off";
import { durationText } from "../lib/timesheet";
import { heldInMinutes, type Unit } from "../lib/unit-facts";
import { signedCountedText } from "../lib/units";
import {
  byDate,
  lengthText,
  maxWeeks,
  nextAfter,
  parseLength,
  type PatternChange,
  patternChangeText,
  patternProblems,
  patternProblemText,
  type PatternStatus,
  patternStatus,
  patternText,
  totalOf,
  weekdayNames,
  weekOfCycle,
  weeksOf,
  type WorkingPattern,
} from "../lib/working-patterns";

export interface ShownPattern extends WorkingPattern {
  version: number;
  history: PatternChange[];
}

export type PatternFormResult =
  { ok: true; effect?: PatternEffect } | { ok: false; error: string };

function workingWeekText(
  workingWeek: readonly IsoWeekday[],
  standardDay: number,
) {
  const minutes = isoWeekdays.map((day) =>
    workingWeek.includes(day) ? standardDay : 0,
  );
  return `their Country’s Working week, ${patternText({ weeks: 1, minutes })}`;
}

/** The first Monday on or after `today`: where a new pattern is offered from. */
const nextMonday = (today: string) =>
  addDays(today, (8 - isoWeekdayOf(today)) % 7);

/**
 * A Worker's Working pattern tab: what's in force today, an Add button for
 * an Approver who may change them, then their patterns newest first, each
 * in its own colour with its status, summary, days and History, and a
 * last line for what applied before the first.
 */
export function WorkingPatterns({
  name,
  patterns,
  workingWeek,
  standardDay,
  startDate,
  today,
  writable,
  readOnlyNote,
}: {
  name: string;
  patterns: ShownPattern[];
  workingWeek: readonly IsoWeekday[];
  standardDay: number;
  startDate: string;
  today: string;
  writable: boolean;
  readOnlyNote?: React.ReactNode;
}) {
  const [editing, setEditing] = useState<
    { pattern?: ShownPattern; from: string; minutes: number[] } | undefined
  >();
  const [removing, setRemoving] = useState<ShownPattern | undefined>();
  const series = byDate(patterns);
  const current = series.filter(({ from }) => from <= today).at(-1);
  const before = workingWeekText(workingWeek, standardDay);
  const toneOf = (pattern: WorkingPattern) =>
    patternToneOf(series.indexOf(pattern as ShownPattern));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">Working pattern</h2>
          <p className="text-sm text-muted-foreground">
            {current
              ? `Today: ${patternText(current)}, since ${shortDayText(current.from)}.`
              : `Today: ${before}.`}
          </p>
          {readOnlyNote}
        </div>
        {writable && (
          <Button
            onClick={() =>
              setEditing({
                from: nextMonday(today),
                minutes: current?.minutes ?? [
                  ...isoWeekdays.map((day) =>
                    workingWeek.includes(day) ? standardDay : 0,
                  ),
                ],
              })
            }
          >
            <PlusIcon aria-hidden className="size-4" /> Add a Working pattern
          </Button>
        )}
      </div>

      <ol
        aria-label="Working patterns"
        className="flex flex-col divide-y border-y"
      >
        {[...series].reverse().map((pattern) => {
          const tone = toneOf(pattern);
          const status = patternStatus(series, pattern, today);
          const next = nextAfter(series, pattern);
          return (
            <li
              key={pattern.id}
              aria-label={`From ${shortDayText(pattern.from)}`}
              className={cn(
                "flex flex-col gap-3 py-5",
                status === "Past" && "opacity-75",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn("size-2.5 rounded-full", tone.dot)}
                  />
                  <h3 className="font-medium">
                    From {shortDayText(pattern.from)}
                    {next && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        to {shortDayText(addDays(next.from, -1))}
                      </span>
                    )}
                  </h3>
                  <StatusBadge status={status} />
                </div>
                {writable && (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setEditing({
                          pattern,
                          from: pattern.from,
                          minutes: pattern.minutes,
                        })
                      }
                    >
                      <PencilSquareIcon aria-hidden className="size-4" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRemoving(pattern)}
                    >
                      <TrashIcon aria-hidden className="size-4" /> Remove
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {patternText(pattern)}
              </p>
              <PatternTable
                minutes={pattern.minutes}
                tone={tone.chip}
                shadedWeek={
                  status === "In force" && pattern.weeks > 1
                    ? weekOfCycle(pattern, today)
                    : undefined
                }
              />
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  History
                </summary>
                <ol className="flex flex-col gap-1 pt-2">
                  {pattern.history.map((change, i) => (
                    <li key={i}>{patternChangeText(change, shortDayText)}</li>
                  ))}
                </ol>
              </details>
            </li>
          );
        })}
        <li className="py-5 text-sm text-muted-foreground">
          {series.length > 0
            ? `Before ${shortDayText(series[0]!.from)}: ${before}.`
            : `With no Working pattern, ${name} has ${before}.`}
        </li>
      </ol>

      {editing && (
        <PatternDialog
          key={editing.pattern?.id ?? "new"}
          editing={editing}
          series={series}
          startDate={startDate}
          today={today}
          onClose={() => setEditing(undefined)}
        />
      )}
      {removing && (
        <RemoveDialog
          pattern={removing}
          series={series}
          before={before}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: PatternStatus }) {
  return (
    <Badge
      variant={
        status === "In force"
          ? "default"
          : status === "Coming"
            ? "secondary"
            : "outline"
      }
    >
      {status}
    </Badge>
  );
}

/** A pattern drawn read-only: a row per week, a column per day, each week's total. */
function PatternTable({
  minutes,
  shadedWeek,
  tone,
}: {
  minutes: number[];
  shadedWeek?: number;
  tone: string;
}) {
  const weeks = weeksOf(minutes);
  return (
    <table className="w-fit text-sm tabular-nums">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="w-16" />
          {weekdayNames.map((day) => (
            <th key={day} className="w-16 px-1 pb-1 text-center font-normal">
              {day}
            </th>
          ))}
          <th className="w-16 px-1 pb-1 text-right font-normal">Week</th>
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, i) => (
          <tr
            key={i}
            aria-current={shadedWeek === i ? "true" : undefined}
            className={cn(shadedWeek === i && "bg-primary/5")}
          >
            <th
              scope="row"
              className="w-16 pr-2 text-left text-xs font-normal text-muted-foreground"
            >
              {weeks.length > 1 ? `Week ${i + 1}` : ""}
            </th>
            {week.map((length, day) => (
              <td key={day} className="px-1 py-0.5 text-center">
                <span
                  className={cn(
                    "inline-block w-14 rounded px-1 py-0.5",
                    length > 0
                      ? cn(tone, "font-medium")
                      : "text-muted-foreground",
                  )}
                >
                  {lengthText(length)}
                </span>
              </td>
            ))}
            <td className="px-1 text-right text-muted-foreground">
              {durationText(totalOf(week))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A length as the grid shows it to edit: empty for a day not worked. */
const cellOf = (minutes: number) =>
  minutes === 0 ? "" : durationText(minutes);

/**
 * Adds a pattern, or edits `editing.pattern`'s date or days: In force
 * from, Repeats every 1 to 4 weeks (a week added copying the last), and a
 * grid of lengths, with what's wrong listed under it. Saving is refused
 * while anything is.
 */
function PatternDialog({
  editing,
  series,
  startDate,
  today,
  onClose,
}: {
  editing: { pattern?: ShownPattern; from: string; minutes: number[] };
  series: ShownPattern[];
  startDate: string;
  today: string;
  onClose: () => void;
}) {
  const id = useId();
  const fetcher = useFetcher<PatternFormResult>();
  const preview = useFetcher<PatternFormResult>();
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [from, setFrom] = useState(editing.from);
  const [cells, setCells] = useState(() =>
    weeksOf(editing.minutes).map((week) => week.map(cellOf)),
  );
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  useEffect(() => {
    if (result?.ok) onClose();
  }, [result, onClose]);

  const minutes = cells.flat().map(parseLength);
  const problems = patternProblems(
    { from, weeks: cells.length, minutes },
    {
      startDate,
      takenDates: series
        .filter((pattern) => pattern !== editing.pattern)
        .map((pattern) => pattern.from),
    },
  );
  const intent = editing.pattern ? "edit" : "add";
  const seeWhatItDoes = () => {
    const fields = new FormData(form.current!);
    fields.set("intent", `preview-${intent}`);
    void preview.submit(fields, { method: "post" });
    setStep("review");
  };
  const previewed = preview.state === "idle" ? preview.data : undefined;
  const setCell = (w: number, d: number, value: string) =>
    setCells(
      cells.map((week, i) =>
        i === w ? week.map((cell, j) => (j === d ? value : cell)) : week,
      ),
    );
  const setWeeks = (n: number) =>
    setCells(
      n > cells.length
        ? [
            ...cells,
            ...Array.from({ length: n - cells.length }, () => [
              ...cells.at(-1)!,
            ]),
          ]
        : cells.slice(0, n),
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editing.pattern ? "Edit Working pattern" : "Add a Working pattern"}
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              Step {step === "edit" ? 1 : 2} of 2
            </span>
          </DialogTitle>
          <DialogDescription>
            {step === "edit"
              ? "When it comes into force, and how long each day is."
              : "What it does to what’s already counted. Nothing changes until you save."}
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form ref={form} method="post" className="flex flex-col gap-4">
          <input type="hidden" name="intent" value={intent} />
          {editing.pattern && (
            <input type="hidden" name="id" value={editing.pattern.id} />
          )}
          <input type="hidden" name="weeks" value={cells.length} />
          {minutes.map((length, i) => (
            <input key={i} type="hidden" name="minutes" value={length ?? ""} />
          ))}
          {/* Kept, hidden, at step 2: its fields are what's saved. */}
          <div hidden={step !== "edit"} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5 text-sm">
              <label htmlFor={`${id}-from`} className="font-medium">
                In force from
              </label>
              <DatePicker
                id={`${id}-from`}
                name="from"
                value={from}
                min={startDate}
                required
                onValueChange={setFrom}
                className="w-56"
              />
              {from !== "" && from < today && (
                <span className="text-xs text-muted-foreground">
                  A date gone: Time off from then is counted again.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Repeats every</span>
              {Array.from({ length: maxWeeks }, (_, i) => i + 1).map((n) => (
                <Button
                  key={n}
                  type="button"
                  size="sm"
                  aria-pressed={cells.length === n}
                  variant={cells.length === n ? "default" : "outline"}
                  onClick={() => setWeeks(n)}
                >
                  {n === 1 ? "week" : `${n} weeks`}
                </Button>
              ))}
            </div>
            <table className="w-fit text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  {cells.length > 1 && <th />}
                  {weekdayNames.map((day) => (
                    <th
                      key={day}
                      className="px-0.5 pb-1 text-center font-normal"
                    >
                      {day}
                    </th>
                  ))}
                  <th className="px-1 pb-1 text-right font-normal">Week</th>
                </tr>
              </thead>
              <tbody>
                {cells.map((week, w) => (
                  <tr key={w}>
                    {cells.length > 1 && (
                      <td className="pr-2 text-xs whitespace-nowrap text-muted-foreground">
                        Week {w + 1}
                      </td>
                    )}
                    {week.map((cell, d) => (
                      <td key={d} className="px-0.5 py-0.5">
                        <Input
                          aria-label={`Week ${w + 1}, ${weekdayNames[d]}`}
                          value={cell}
                          placeholder="–"
                          aria-invalid={parseLength(cell) === null}
                          onChange={(event) =>
                            setCell(w, d, event.target.value)
                          }
                          className={cn(
                            "h-8 w-16 text-center tabular-nums",
                            parseLength(cell) === null &&
                              "border-destructive ring-1 ring-destructive",
                            (parseLength(cell) ?? 0) > 0 && "bg-primary/5",
                          )}
                        />
                      </td>
                    ))}
                    <td className="px-1 text-right text-muted-foreground">
                      {durationText(
                        totalOf(week.map((cell) => parseLength(cell) ?? 0)),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              Each day’s length, net of breaks: 7h30, 7:30 or 7.5. Empty is a
              day not worked. Week 1 is the week it comes into force.
            </p>
            {problems.length > 0 && (
              <ul
                aria-label="Problems"
                className="flex flex-col gap-1 text-sm text-destructive"
              >
                {problems.map((problem) => (
                  <li key={problem} className="flex gap-1.5">
                    <ExclamationTriangleIcon
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0"
                    />
                    {patternProblemText(problem, startDate, shortDayText)}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {step === "review" && (
            <div className="relative flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
              <p className="rounded-md bg-muted/50 p-3 text-sm font-medium">
                From {shortDayText(from)}:{" "}
                {patternText({
                  weeks: cells.length,
                  minutes: minutes.map((m) => m ?? 0),
                })}
              </p>
              <EffectOf preview={previewed} />
            </div>
          )}
          {result && !result.ok && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {result.error}
            </p>
          )}
          <DialogFooter>
            {step === "edit" ? (
              <>
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={problems.length > 0}
                  onClick={seeWhatItDoes}
                >
                  See what it does{" "}
                  <ChevronRightIcon aria-hidden className="size-4" />
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep("edit")}
                >
                  <ChevronLeftIcon aria-hidden className="size-4" /> Back
                </Button>
                <Button
                  type="submit"
                  disabled={!previewed?.ok || fetcher.state !== "idle"}
                >
                  Save
                </Button>
              </>
            )}
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Removes `pattern`, saying which pattern runs on in its place, or the
 * Working week, and that its History is kept.
 */
function RemoveDialog({
  pattern,
  series,
  before,
  onClose,
}: {
  pattern: ShownPattern;
  series: ShownPattern[];
  before: string;
  onClose: () => void;
}) {
  const fetcher = useFetcher<PatternFormResult>();
  const preview = useFetcher<PatternFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  useEffect(() => {
    if (result?.ok) onClose();
  }, [result, onClose]);
  const { submit } = preview;
  useEffect(() => {
    void submit(
      { intent: "preview-remove", id: pattern.id },
      { method: "post" },
    );
  }, [submit, pattern.id]);
  const previewed = preview.state === "idle" ? preview.data : undefined;
  const earlier = series.filter(({ from }) => from < pattern.from).at(-1);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Remove the Working pattern from {shortDayText(pattern.from)}?
          </DialogTitle>
          <DialogDescription>
            {earlier
              ? `The one from ${shortDayText(earlier.from)} runs on in its place: ${patternText(earlier)}.`
              : `${before.charAt(0).toUpperCase()}${before.slice(1)} applies in its place.`}{" "}
            Its History is kept.
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form method="post">
          <input type="hidden" name="intent" value="remove" />
          <input type="hidden" name="id" value={pattern.id} />
          <div className="relative max-h-[60vh] overflow-y-auto pb-4">
            <EffectOf preview={previewed} />
          </div>
          {result && !result.ok && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {result.error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!previewed?.ok || fetcher.state !== "idle"}
            >
              Remove
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}

/** Whether a Balance goes below nothing: one not known yet (ADR 0125) can't. */
const goesBelow = ({
  unsure,
  after,
}: Pick<PatternEffect["balances"][number], "unsure" | "after">) =>
  after.left < 0 && unsure !== "notKnown";

/**
 * A figure before and after in `unit`, below nothing with a minus: the
 * after alone, faint, if it doesn't move. Hours are minutes, "74h 19m".
 */
function Moved({
  before,
  after,
  unit,
}: {
  before: number;
  after: number;
  unit: Unit;
}) {
  const amountText = (amount: number) => signedCountedText(amount, unit);
  if (before === after) {
    return <span className="text-muted-foreground">{amountText(after)}</span>;
  }
  return (
    <>
      <s className="text-muted-foreground">{amountText(before)}</s> →{" "}
      <strong>{amountText(after)}</strong>
    </>
  );
}

/**
 * What a change does, as the preview answered it, while it's worked out,
 * or why it would be refused.
 */
function EffectOf({ preview }: { preview: PatternFormResult | undefined }) {
  if (!preview) {
    return (
      <p className="text-sm text-muted-foreground">Working out what it does…</p>
    );
  }
  if (!preview.ok) {
    return (
      <p role="alert" className="text-sm font-medium text-destructive">
        {preview.error}
      </p>
    );
  }
  return preview.effect ? (
    <PatternEffectTables effect={preview.effect} />
  ) : null;
}

/**
 * What a change does to what's already counted: the date it Recounts
 * from, each Balance that moves (warning where one goes below nothing),
 * each Time off Recounted, and the Timesheet days that become or stop
 * being Missing.
 */
function PatternEffectTables({ effect }: { effect: PatternEffect }) {
  const { balances, timeOff, newlyMissing, noLongerMissing } = effect;
  if (
    balances.length === 0 &&
    timeOff.length === 0 &&
    newlyMissing.length === 0 &&
    noLongerMissing.length === 0
  ) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing already counted changes: no Time off, Balance or Timesheet day
        is affected.
      </p>
    );
  }
  const days = (dates: string[]) => dates.map(shortDayText).join(", ");
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm">
        Recounts their Time off from{" "}
        <strong>{shortDayText(effect.from)}</strong>
        {effect.daysGone && ", days gone included"}.
      </p>
      {balances.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Balances</h4>
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr className="text-left">
                <th className="font-normal">Leave year</th>
                <th className="text-right font-normal">Entitlement</th>
                <th className="text-right font-normal">Taken and booked</th>
                <th className="text-right font-normal">Left</th>
              </tr>
            </thead>
            <tbody>
              {balances.map(
                ({ typeId, typeName, unit, bounds, unsure, before, after }) => (
                  <tr key={`${typeId} ${bounds.start}`} className="border-t">
                    <th scope="row" className="py-1 text-left font-normal">
                      {typeName}
                      <span className="block text-xs text-muted-foreground">
                        {leaveYearDatesText(bounds)}
                        {unsure &&
                          (unsure === "expected"
                            ? ", expected"
                            : ", what carries into it not known yet")}
                      </span>
                    </th>
                    <td className="text-right">
                      <Moved
                        before={before.entitlement}
                        after={after.entitlement}
                        unit={unit}
                      />
                      {(before.forNextYear ?? after.forNextYear) !==
                        undefined && (
                        <span className="block text-xs">
                          <Moved
                            before={before.forNextYear ?? 0}
                            after={after.forNextYear ?? 0}
                            unit={unit}
                          />{" "}
                          for the next Leave year
                        </span>
                      )}
                    </td>
                    <td className="text-right">
                      <Moved
                        before={before.takenAndBooked}
                        after={after.takenAndBooked}
                        unit={unit}
                      />
                    </td>
                    <td
                      className={cn(
                        "text-right",
                        goesBelow({ unsure, after }) && "text-destructive",
                      )}
                    >
                      <Moved
                        before={before.left}
                        after={after.left}
                        unit={unit}
                      />
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {balances.some(goesBelow) && (
            <p className="flex gap-1.5 text-xs text-destructive">
              <ExclamationTriangleIcon
                aria-hidden
                className="size-4 shrink-0"
              />
              A Balance goes below nothing. Their Time off stays as it is:
              nothing is re-requested or refused.
            </p>
          )}
        </section>
      )}
      {timeOff.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Time off recounted</h4>
          <ul aria-label="Time off recounted" className="flex flex-col text-sm">
            {timeOff.map(
              ({
                id,
                typeName,
                firstDay,
                lastDay,
                state,
                unit,
                before,
                after,
              }) => (
                <li
                  key={id}
                  className="flex justify-between gap-4 border-t py-1 tabular-nums"
                >
                  <span>
                    {typeName}, {shortDayText(firstDay)}
                    {lastDay
                      ? ` to ${shortDayText(lastDay)}`
                      : ", still open"}{" "}
                    <span className="text-muted-foreground">
                      ({stateNames[state]})
                    </span>
                  </span>
                  <span className="whitespace-nowrap">
                    <Moved
                      before={
                        heldInMinutes(unit) ? before.minutes : before.days
                      }
                      after={heldInMinutes(unit) ? after.minutes : after.days}
                      unit={unit}
                    />
                  </span>
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {(newlyMissing.length > 0 || noLongerMissing.length > 0) && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Timesheet</h4>
          {newlyMissing.length > 0 && (
            <p className="text-sm">
              {newlyMissing.length}{" "}
              {newlyMissing.length === 1 ? "day becomes" : "days become"}{" "}
              Missing:{" "}
              <span className="text-muted-foreground">
                {days(newlyMissing)}
              </span>
            </p>
          )}
          {noLongerMissing.length > 0 && (
            <p className="text-sm">
              {noLongerMissing.length} Missing{" "}
              {noLongerMissing.length === 1 ? "day goes" : "days go"}:{" "}
              <span className="text-muted-foreground">
                {days(noLongerMissing)}
              </span>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
