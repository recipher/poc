import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useId, useState } from "react";
import { useFetcher } from "react-router";

import type { ApproverMay } from "../lib/approver-time-off";
import { isIsoDate, shortDayText } from "../lib/days";
import type { WorkerMay } from "../lib/own-time-off";
import { countedText } from "../lib/units";
import { countsEveryDay, daysText, type Unit } from "../lib/policies";
import { daysSentence, spanDaysOf } from "../lib/day-lengths";
import {
  type CountedDay,
  countTimeOffIn,
  spanProblem,
  spanText,
  stateNames,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off";
import type { HistoryLine } from "../lib/time-off-history";
import {
  mostReasonCharacters,
  type OfferedType,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { type WhatFor, whatForHeading } from "../lib/occasions";
import { countsAgainstNothingText } from "../lib/uncounted";
import { typeColour } from "../lib/type-colours";
import type { WorkingCalendar } from "../lib/working-days";
import { proposedLimitsOf } from "../lib/limits";
import { type RuleEmployment } from "../lib/scheduling";
import { requirementChangesOf } from "../lib/requirements";
import { BrokenLimits } from "./broken-limits";
import { StateBadge } from "./state-badge";
import { Choice, Field } from "./time-off-form";

/** Time off opened, with its History and what may be done. */
export interface OpenedTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  days: number | null;
  /**
   * What its days count: calendar days for leave in weeks or calendar days (ADR 0084), or
   * in hours their minutes.
   */
  unit: Unit;
  /** Its counted days, each with its minutes: none while it's Open. */
  counted?: CountedDay[];
  /** The Arrival it's for, in words, if it's for one. */
  arrival?: string;
  /**
   * What it's for, if its Type counted per Occasion: its Case, if it
   * has one, the day it happens or began, and its History, newest first.
   */
  occasion?: WhatFor & { history: HistoryLine[] };
  /**
   * Whether it counts against nothing, as its Type now counts only what's
   * for something that happened, and it isn't.
   */
  countsAgainstNothing?: boolean;
  /** Its Type's place in the palette (`colourIndexes`). */
  colour: number;
  /** Its History, newest first. */
  history: HistoryLine[];
  /**
   * What the User, its Worker, may do to it now: none on a Worker's page
   * in Team, where the page gives its own actions.
   */
  may?: WorkerMay;
  /**
   * The Limits of its Type's Scheduling rules the Block it's part of
   * breaks, worded: none where none is broken.
   */
  brokenLimits?: { line: string; agreed: boolean }[];
  /**
   * Its Type's Scheduling rules, with the Standing Time off of it, where
   * its Effective Policy starts a Leave year and the Worker's employment,
   * that cancelling it or changing its dates is judged with, when it has
   * any.
   */
  scheduling?: NonNullable<OfferedType["scheduling"]> & {
    employed: RuleEmployment;
  };
  /** For Open Absence, how it stands today. */
  open?: {
    soFar: number;
    /** Its minutes so far, for a Type counted in hours. */
    soFarMinutes: number;
    runsInto: {
      id: string;
      typeName: string;
      state: TimeOffState;
      firstDay: string;
      lastDay: string | null;
      startsAfternoon: boolean;
      endsMorning: boolean;
    }[];
  };
}

/**
 * The Requirements cancelling `timeOff`, or changing its dates to `to`,
 * would put back to not yet booked, in warnings: none where its Type has
 * no Scheduling rules.
 */
const unbooksOf = (
  timeOff: OpenedTimeOff,
  calendar: WorkingCalendar,
  today: string,
  to?: TimeOffSpan,
) =>
  timeOff.scheduling
    ? requirementChangesOf({
        ...timeOff.scheduling,
        calendar,
        today,
        removing: timeOff.id,
        ...(to && { adding: to }),
      }).unbooks
    : [];

/** Amber warnings, one a line. */
function Warnings({ lines }: { lines: readonly string[] }) {
  return lines.map((line) => (
    <p
      key={line}
      className="text-xs font-medium text-amber-700 dark:text-amber-400"
    >
      {line}
    </p>
  ));
}

/** Its dates in words, an Open one's from its first day. */
const datesText = (timeOff: OpenedTimeOff) =>
  timeOff.lastDay === null
    ? `From ${shortDayText(timeOff.firstDay)}, with no last day yet`
    : spanText({ ...timeOff, lastDay: timeOff.lastDay });

/**
 * Opened Time off: its Type, state, dates, count and History, and only
 * what the User may do to it now: change its dates, give back days still
 * to come, end Open Absence, withdraw or cancel it. Open Absence says
 * what it counts so far and the Leave it runs into. Where they may do
 * nothing, it says who can. Time's own, for My time off's dialog, and for the
 * dialog on a Worker's page in Team, with no `may`, `approver` gives what the
 * Approver may do (correct its dates, or Open Absence's first day, cancel
 * it with a reason, end Open Absence), and `children` follow it; the Time off Open Absence runs into
 * opens with `approver.onOpen`. Leave for an Arrival opens it with
 * `arrival.onOpen`. Standing Time off whose Block breaks a Limit of its
 * Type's Scheduling rules says so, as its Balance card does, and to an
 * Approver deciding it, that approving it agrees to it.
 */
export function TimeOffDetail({
  timeOff,
  calendar,
  today,
  onClose,
  approver,
  arrival,
  children,
}: {
  timeOff: OpenedTimeOff;
  /** The Worker's Working days, to count changed dates before they're sent. */
  calendar: WorkingCalendar;
  today: string;
  onClose: () => void;
  /** On a Worker's page in Team: what the Approver may do, and to whom. */
  approver?: {
    may: ApproverMay;
    workerName: string;
    onOpen: (id: string) => void;
  };
  /** For leave for a shown Arrival: opening it, and what that's called. */
  arrival?: { label: string; onOpen: () => void };
  children?: React.ReactNode;
}) {
  const [changing, setChanging] = useState(false);
  const [ending, setEnding] = useState(false);
  const { may } = timeOff;
  const standing = ["requested", "approved", "recorded"].includes(
    timeOff.state,
  );
  const { lastDay, counted } = timeOff;
  const spanDays =
    lastDay !== null && counted
      ? spanDaysOf(calendar, { ...timeOff, lastDay }, counted)
      : undefined;
  const sentence =
    spanDays &&
    daysSentence(timeOff.typeName, timeOff.unit, calendar, spanDays);
  // What cancelling it would undo, said before the one click that does.
  const cancelling =
    standing && !changing && !ending && (may?.cancel || approver?.may.cancel)
      ? unbooksOf(timeOff, calendar, today)
      : [];
  return (
    <section
      aria-label="Opened time off"
      className="flex flex-col gap-3 text-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-medium">
          <span
            aria-hidden
            className={cn(
              "size-2.5 rounded-full",
              typeColour(timeOff.colour).solid,
            )}
          />
          {timeOff.typeName}
        </h2>
        <StateBadge state={timeOff.state} />
      </div>
      <p>
        {datesText(timeOff)}
        <span className="text-muted-foreground">
          {" · "}
          {timeOff.days !== null
            ? countedText(
                timeOff.unit === "hours" && counted
                  ? counted.reduce((total, { minutes }) => total + minutes, 0)
                  : timeOff.days,
                timeOff.unit,
              )
            : timeOff.open
              ? `${
                  timeOff.unit === "hours"
                    ? countedText(timeOff.open.soFarMinutes, "hours")
                    : countedText(timeOff.open.soFar, timeOff.unit)
                } so far`
              : "counting so far"}
        </span>
      </p>
      {sentence && <p className="text-xs text-muted-foreground">{sentence}</p>}
      {timeOff.countsAgainstNothing && <p>{countsAgainstNothingText}</p>}
      {standing && (
        <BrokenLimits
          label="Limits"
          limits={timeOff.brokenLimits ?? []}
          approving={
            approver?.may.correct === true && timeOff.state === "requested"
          }
        />
      )}
      {timeOff.arrival && (
        <p className="flex flex-wrap items-center gap-2">
          {timeOff.arrival}
          {arrival && (
            <Button size="sm" variant="ghost" onClick={arrival.onOpen}>
              {arrival.label}
            </Button>
          )}
        </p>
      )}
      {timeOff.occasion && (
        <section aria-label="What it’s for" className="flex flex-col gap-1">
          <p>{whatForHeading(timeOff.occasion)}</p>
          <ol className="flex flex-col gap-1 border-l pl-3 text-xs text-muted-foreground">
            {timeOff.occasion.history.map((line) => (
              <li key={line.id}>{line.words}</li>
            ))}
          </ol>
        </section>
      )}
      {timeOff.open?.runsInto.map((other) => {
        const what = `${other.typeName}, ${
          other.lastDay === null
            ? shortDayText(other.firstDay)
            : spanText({ ...other, lastDay: other.lastDay })
        } (${stateNames[other.state]})`;
        return (
          <p key={other.id} className="text-muted-foreground">
            It runs into {approver ? "their" : "your"}{" "}
            {approver ? (
              <button
                type="button"
                className="underline"
                onClick={() => approver.onOpen(other.id)}
              >
                {what}
              </button>
            ) : (
              what
            )}
            : those days stay {other.typeName} and aren’t counted here
            {approver ? ". Cut or cancel it to end this inside it." : "."}
          </p>
        );
      })}
      <section aria-label="History">
        <ol className="flex flex-col gap-1 border-l pl-3 text-xs text-muted-foreground">
          {timeOff.history.map((line) => (
            <li key={line.id}>
              {line.words}
              {line.reason && (
                <span className="block text-foreground">“{line.reason}”</span>
              )}
            </li>
          ))}
        </ol>
      </section>
      <Warnings lines={cancelling} />
      {!may ? (
        <>
          {approver &&
            (ending && approver.may.end ? (
              <EndAbsence
                timeOff={timeOff}
                calendar={calendar}
                today={today}
                onDone={() => setEnding(false)}
              />
            ) : changing && approver.may.correct && timeOff.lastDay === null ? (
              <CorrectOpenStart
                timeOff={timeOff}
                today={today}
                onDone={() => setChanging(false)}
              />
            ) : changing && approver.may.correct ? (
              <ChangeDates
                key={`${timeOff.firstDay}${timeOff.lastDay}`}
                timeOff={timeOff}
                giveBack={false}
                correcting
                calendar={calendar}
                today={today}
                onDone={() => setChanging(false)}
              />
            ) : approver.may.end ||
              approver.may.correct ||
              approver.may.cancel ? (
              <div className="flex flex-wrap gap-2">
                {approver.may.end && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEnding(true)}
                  >
                    End it
                  </Button>
                )}
                {approver.may.correct && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setChanging(true)}
                  >
                    Correct dates
                  </Button>
                )}
                {approver.may.cancel && (
                  <CancelWithReason
                    id={timeOff.id}
                    workerName={approver.workerName}
                  />
                )}
              </div>
            ) : null)}
          {children}
        </>
      ) : ending && may.end ? (
        <EndAbsence
          timeOff={timeOff}
          calendar={calendar}
          today={today}
          onDone={() => setEnding(false)}
        />
      ) : changing && may.change ? (
        <ChangeDates
          // A fresh editor each time it's opened, as the Time off now is.
          key={`${timeOff.firstDay}${timeOff.lastDay}`}
          timeOff={timeOff}
          giveBack={may.change.kind === "giveBack"}
          calendar={calendar}
          today={today}
          onDone={() => setChanging(false)}
        />
      ) : may.change || may.end || may.cancel ? (
        <div className="flex flex-wrap gap-2">
          {may.end && (
            <Button size="sm" variant="outline" onClick={() => setEnding(true)}>
              End it
            </Button>
          )}
          {may.change && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setChanging(true)}
            >
              {may.change.kind === "giveBack"
                ? "Give back days"
                : "Change dates"}
            </Button>
          )}
          {may.cancel && <CancelButton id={timeOff.id} how={may.cancel} />}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {standing
            ? "You can’t change this now: an Approver can."
            : "Nothing more can happen to this: ask again with a new request."}
        </p>
      )}
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </section>
  );
}

/** Withdraws a request, or cancels what stands, in one click. */
function CancelButton({
  id,
  how,
}: {
  id: string;
  how: NonNullable<WorkerMay["cancel"]>;
}) {
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  return (
    <fetcher.Form method="post" className="contents">
      <input type="hidden" name="intent" value="cancel-time-off" />
      <input type="hidden" name="id" value={id} />
      <Button
        size="sm"
        variant="destructive"
        type="submit"
        disabled={fetcher.state !== "idle"}
      >
        {how === "withdraw" ? "Withdraw" : "Cancel time off"}
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </fetcher.Form>
  );
}

/**
 * An Approver's cancelling, with an optional reason for the Worker, kept
 * in the History: one click to ask why, one to cancel.
 */
function CancelWithReason({
  id,
  workerName,
}: {
  id: string;
  workerName: string;
}) {
  const fieldId = useId();
  const fetcher = useFetcher<TimeOffFormResult>();
  const [asking, setAsking] = useState(false);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const error = result && "errors" in result ? result.errors.form : undefined;
  if (!asking) {
    return (
      <Button size="sm" variant="destructive" onClick={() => setAsking(true)}>
        Cancel time off
      </Button>
    );
  }
  return (
    <fetcher.Form
      method="post"
      className="flex w-full flex-col gap-2 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="cancel-time-off" />
      <input type="hidden" name="id" value={id} />
      <label htmlFor={fieldId} className="text-sm font-medium">
        Why, for {workerName} to read
      </label>
      <p className="text-xs text-muted-foreground">
        Optional. It shows in the History.
      </p>
      <Textarea
        id={fieldId}
        name="reason"
        rows={2}
        maxLength={mostReasonCharacters}
        autoFocus
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="destructive"
          type="submit"
          disabled={fetcher.state !== "idle"}
        >
          Cancel it
        </Button>
        <Button
          size="sm"
          type="button"
          variant="ghost"
          onClick={() => setAsking(false)}
        >
          Never mind
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fetcher.Form>
  );
}

/**
 * Changes opened Time off's dates and Half days, or, giving back, only
 * takes days off it. Says what the new dates count before they're sent.
 */
function ChangeDates({
  timeOff,
  giveBack,
  correcting = false,
  calendar,
  today,
  onDone,
}: {
  timeOff: OpenedTimeOff;
  giveBack: boolean;
  /** An Approver's correction: any dates, its state staying. */
  correcting?: boolean;
  calendar: WorkingCalendar;
  today: string;
  onDone: () => void;
}) {
  const id = useId();
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);
  const errors: Partial<Record<TimeOffField, string>> =
    result && "errors" in result ? result.errors : {};

  const [firstDay, setFirstDay] = useState(timeOff.firstDay);
  const [lastDay, setLastDay] = useState(timeOff.lastDay ?? "");
  const oneDay = firstDay === lastDay;
  const [half, setHalf] = useState(
    timeOff.startsAfternoon
      ? "afternoon"
      : timeOff.endsMorning
        ? "morning"
        : "all",
  );
  const [from, setFrom] = useState(
    timeOff.startsAfternoon ? "afternoon" : "morning",
  );
  const [to, setTo] = useState(timeOff.endsMorning ? "midday" : "end");

  const datesGiven = isIsoDate(firstDay) && isIsoDate(lastDay);
  // Leave counted in weeks or calendar days has no Half days (ADR 0084).
  const everyDay = countsEveryDay(timeOff.unit);
  const span: TimeOffSpan | undefined = !datesGiven
    ? undefined
    : everyDay
      ? { firstDay, lastDay, startsAfternoon: false, endsMorning: false }
      : {
          firstDay,
          lastDay,
          startsAfternoon: oneDay ? half === "afternoon" : from === "afternoon",
          endsMorning: oneDay ? half === "morning" : to === "midday",
        };
  const problem = span && spanProblem(span);
  const counted =
    span && !problem ? countTimeOffIn(timeOff.unit, calendar, span) : undefined;
  // The Limits of its Scheduling rules the change would break: notice
  // only for the days it adds.
  const brokenLimits =
    span && !problem && timeOff.scheduling
      ? proposedLimitsOf({
          ...timeOff.scheduling,
          proposed: span,
          replacing: timeOff.id,
          calendar,
          today,
        })
      : [];
  const within = giveBack
    ? { min: timeOff.firstDay, max: timeOff.lastDay ?? undefined }
    : {};
  // What the new dates would undo, never refused.
  const unbooks =
    span && !problem ? unbooksOf(timeOff, calendar, today, span) : [];

  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="Change dates"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="change-time-off" />
      <input type="hidden" name="id" value={timeOff.id} />
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${id}-first`} label="First day" error={errors.firstDay}>
          <DatePicker
            id={`${id}-first`}
            name="firstDay"
            value={firstDay}
            {...within}
            onValueChange={(value) => {
              setFirstDay(value);
              if (lastDay === "" || lastDay < value) setLastDay(value);
            }}
            required
          />
        </Field>
        <Field id={`${id}-last`} label="Last day" error={errors.lastDay}>
          <DatePicker
            id={`${id}-last`}
            name="lastDay"
            value={lastDay}
            {...within}
            min={firstDay || within.min}
            onValueChange={setLastDay}
            required
          />
        </Field>
      </div>
      {everyDay ? null : oneDay ? (
        <Choice
          name="half"
          legend="Half days"
          value={half}
          onChange={setHalf}
          options={[
            ["all", "All day"],
            ["morning", "Morning"],
            ["afternoon", "Afternoon"],
          ]}
        />
      ) : (
        <>
          <Choice
            name="from"
            legend="Starts"
            value={from}
            onChange={setFrom}
            options={[
              ["morning", "From the morning"],
              ["afternoon", "From the afternoon"],
            ]}
          />
          <Choice
            name="to"
            legend="Ends"
            value={to}
            onChange={setTo}
            options={[
              ["end", "To the end of the day"],
              ["midday", "To midday"],
            ]}
          />
        </>
      )}
      <p aria-live="polite">
        {problem ? (
          <span className="text-destructive">{problem}</span>
        ) : counted ? (
          <>
            Counts <strong>{countedText(counted.total, timeOff.unit)}</strong>
            {giveBack
              ? ". Giving days back needs no approval."
              : correcting || timeOff.state === "requested"
                ? `. It stays ${stateNames[timeOff.state]}.`
                : "."}
          </>
        ) : null}
      </p>
      {brokenLimits.map((warning) => (
        <p
          key={warning}
          className="text-sm font-medium text-amber-700 dark:text-amber-400"
        >
          {warning}
        </p>
      ))}
      <Warnings lines={unbooks} />
      {errors.form && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={fetcher.state !== "idle"}>
          {giveBack ? "Give back" : "Save"}
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>
          Never mind
        </Button>
      </div>
    </fetcher.Form>
  );
}

/**
 * An Approver's correction of Open Absence's first day, perhaps its
 * afternoon, up to today: it stays Recorded, with no last day.
 */
function CorrectOpenStart({
  timeOff,
  today,
  onDone,
}: {
  timeOff: OpenedTimeOff;
  today: string;
  onDone: () => void;
}) {
  const id = useId();
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);
  const errors: Partial<Record<TimeOffField, string>> =
    result && "errors" in result ? result.errors : {};
  const [firstDay, setFirstDay] = useState(timeOff.firstDay);
  const [from, setFrom] = useState(
    timeOff.startsAfternoon ? "afternoon" : "morning",
  );

  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="Correct first day"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="change-time-off" />
      <input type="hidden" name="id" value={timeOff.id} />
      <input type="hidden" name="open" value="on" />
      <Field id={`${id}-first`} label="First day" error={errors.firstDay}>
        <DatePicker
          id={`${id}-first`}
          name="firstDay"
          value={firstDay}
          max={today}
          onValueChange={setFirstDay}
          required
        />
      </Field>
      {!countsEveryDay(timeOff.unit) && (
        <Choice
          name="from"
          legend="Starts"
          value={from}
          onChange={setFrom}
          options={[
            ["morning", "From the morning"],
            ["afternoon", "From the afternoon"],
          ]}
        />
      )}
      <p>It stays {stateNames[timeOff.state]}, with no last day.</p>
      {errors.form && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={fetcher.state !== "idle"}>
          Save
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>
          Never mind
        </Button>
      </div>
    </fetcher.Form>
  );
}

/**
 * Gives Open Absence its last day, perhaps ending at midday, today's
 * unless changed. Says what it would count before it's sent.
 */
function EndAbsence({
  timeOff,
  calendar,
  today,
  onDone,
}: {
  timeOff: OpenedTimeOff;
  calendar: WorkingCalendar;
  today: string;
  onDone: () => void;
}) {
  const id = useId();
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);
  const errors: Partial<Record<TimeOffField, string>> =
    result && "errors" in result ? result.errors : {};

  const [lastDay, setLastDay] = useState(
    today < timeOff.firstDay ? timeOff.firstDay : today,
  );
  const [to, setTo] = useState("end");
  const span: TimeOffSpan | undefined = isIsoDate(lastDay)
    ? {
        firstDay: timeOff.firstDay,
        lastDay,
        startsAfternoon: timeOff.startsAfternoon,
        endsMorning: to === "midday",
      }
    : undefined;
  const problem = span && spanProblem(span);
  const counted =
    span && !problem ? countTimeOffIn(timeOff.unit, calendar, span) : undefined;

  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="End absence"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="end-time-off" />
      <input type="hidden" name="id" value={timeOff.id} />
      <Field id={`${id}-last`} label="Last day" error={errors.lastDay}>
        <DatePicker
          id={`${id}-last`}
          name="lastDay"
          value={lastDay}
          min={timeOff.firstDay}
          onValueChange={setLastDay}
          required
        />
      </Field>
      {!countsEveryDay(timeOff.unit) && (
        <Choice
          name="to"
          legend="Ends"
          value={to}
          onChange={setTo}
          options={[
            ["end", "To the end of the day"],
            ["midday", "To midday"],
          ]}
        />
      )}
      <p aria-live="polite">
        {problem ? (
          <span className="text-destructive">{problem}</span>
        ) : counted ? (
          <>
            Counts{" "}
            <strong>
              {countsEveryDay(timeOff.unit)
                ? countedText(counted.total, timeOff.unit)
                : daysText(counted.total)}
            </strong>
            .
          </>
        ) : null}
      </p>
      {errors.form && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={fetcher.state !== "idle"}>
          Save
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>
          Never mind
        </Button>
      </div>
    </fetcher.Form>
  );
}
