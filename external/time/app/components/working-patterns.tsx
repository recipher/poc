import {
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { type IsoWeekday, isoWeekdays } from "@poc/ui/lib/working-weeks";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import { addDays, isoWeekdayOf } from "../lib/days";
import { patternToneOf } from "../lib/pattern-tones";
import { sentenceCase } from "../lib/policies";
import { toastFields } from "../lib/time-off-toasts";
import { durationText } from "../lib/timesheet";
import {
  type PatternFormResult,
  previewOf,
  usePatternSaved,
} from "../lib/working-pattern-saving";
import {
  byDate,
  lengthText,
  nextAfter,
  type PatternChange,
  patternChangeText,
  patternName,
  patternStatus,
  patternText,
  totalOf,
  weekdayNames,
  weekOfCycle,
  weeksOf,
  type WorkingPattern,
} from "../lib/working-patterns";
import { dayHead, weekHead, weekName, weekTotal } from "./pattern-grid";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";
import { HiddenFields } from "./policy-dialogs/dialog-parts";
import { Said } from "./said";
import { WorkingPatternDialog } from "./working-pattern-dialog";
import { WorkingPatternEffect } from "./working-pattern-effect";

export interface ShownPattern extends WorkingPattern {
  version: number;
  history: PatternChange[];
}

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
  const series = byDate(patterns);
  const current = series.filter(({ from }) => from <= today).at(-1);
  const before = workingWeekText(workingWeek, standardDay);
  const toneOf = (pattern: WorkingPattern) =>
    patternToneOf(series.indexOf(pattern as ShownPattern));

  return (
    <section
      aria-labelledby="working-pattern"
      tabIndex={-1}
      className="flex flex-col gap-6 outline-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="working-pattern" className="text-lg font-semibold">
            Working pattern
          </h2>
          <p className="text-sm text-muted-foreground">
            {current
              ? `Today: ${patternText(current)}, since ${formatDate(current.from)}.`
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
              aria-label={`From ${formatDate(pattern.from)}`}
              className="flex flex-col gap-3 py-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn("size-2.5 rounded-full", tone.dot)}
                  />
                  <h3 className="font-medium">
                    From {formatDate(pattern.from)}
                    {next && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        to {formatDate(addDays(next.from, -1))}
                      </span>
                    )}
                  </h3>
                  <Badge tone="neutral">{status}</Badge>
                </div>
                {writable && (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit the Working pattern from ${formatDate(pattern.from)}`}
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
                    <RemovePattern
                      name={name}
                      pattern={pattern}
                      series={series}
                      before={before}
                    />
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
                    <li key={i}>
                      <Said words={patternChangeText(change)} />
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          );
        })}
        <li className="py-5 text-sm text-muted-foreground">
          {series.length > 0
            ? `Before ${formatDate(series[0]!.from)}: ${before}.`
            : `With no Working pattern, ${name} has ${before}.`}
        </li>
      </ol>

      {editing && (
        <WorkingPatternDialog
          name={name}
          key={editing.pattern?.id ?? "new"}
          editing={editing}
          series={series}
          startDate={startDate}
          today={today}
          onClose={() => setEditing(undefined)}
        />
      )}
    </section>
  );
}

/** Removes `pattern`, asking first, with what that does to what's counted. */
function RemovePattern({
  name,
  pattern,
  series,
  before,
}: {
  name: string;
  pattern: ShownPattern;
  series: ShownPattern[];
  before: string;
}) {
  const fetcher = useFetcher<PatternFormResult>();
  const { saving, refusal } = usePatternSaved(fetcher);
  const earlier = series.filter(({ from }) => from < pattern.from).at(-1);
  return (
    <ConfirmDialog
      trigger={
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Remove the Working pattern from ${formatDate(pattern.from)}`}
        >
          <TrashIcon aria-hidden className="size-4" /> Remove
        </Button>
      }
      verb="Remove"
      record={`the Working pattern from ${formatDate(pattern.from)}`}
      text={
        <p>
          {earlier
            ? `The one from ${formatDate(earlier.from)} runs on in its place: ${patternText(earlier)}.`
            : `${sentenceCase(before)} applies in its place.`}{" "}
          Its History is kept, and you can add it again.
        </p>
      }
      running={saving}
      error={refusal}
      renderForm={({ children, ...props }) => (
        <fetcher.Form method="post" {...props}>
          <HiddenFields
            fields={{
              intent: "remove",
              id: pattern.id,
              ...toastFields("remove", patternName(name, pattern.from)),
            }}
          />
          {children}
        </fetcher.Form>
      )}
    >
      <RemovingDoes id={pattern.id} />
    </ConfirmDialog>
  );
}

/** What removing it does, asked once its dialog opens. */
function RemovingDoes({ id }: { id: string }) {
  const preview = useFetcher<PatternFormResult>();
  const { submit } = preview;
  useEffect(() => {
    void submit({ intent: "preview-remove", id }, { method: "post" });
  }, [submit, id]);
  return (
    <div className="relative max-h-[50vh] overflow-y-auto">
      <WorkingPatternEffect {...previewOf(preview)} />
    </div>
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
    <Table className="w-fit tabular-nums">
      <TableHeader>
        <PlainRow className="border-0">
          <PlainHead className="w-16" />
          {weekdayNames.map((day) => (
            <PlainHead key={day} scope="col" className={cn(dayHead, "w-16")}>
              {day}
            </PlainHead>
          ))}
          <PlainHead scope="col" className={cn(weekHead, "w-16")}>
            Week
          </PlainHead>
        </PlainRow>
      </TableHeader>
      <TableBody>
        {weeks.map((week, i) => (
          <PlainRow
            key={i}
            aria-current={shadedWeek === i ? "true" : undefined}
            className={cn(
              "border-0",
              shadedWeek === i && "bg-primary/5 hover:bg-primary/5",
            )}
          >
            <PlainHead scope="row" className={cn(weekName, "w-16")}>
              {weeks.length > 1 ? `Week ${i + 1}` : ""}
            </PlainHead>
            {week.map((length, day) => (
              <PlainCell
                key={day}
                className="px-1 py-0.5 text-center align-middle"
              >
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
              </PlainCell>
            ))}
            <PlainCell className={weekTotal}>
              {durationText(totalOf(week))}
            </PlainCell>
          </PlainRow>
        ))}
      </TableBody>
    </Table>
  );
}
