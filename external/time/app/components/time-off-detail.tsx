import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useId, useState } from "react";
import { useFetcher } from "react-router";

import { startsAgainText, type StepShown } from "../lib/approval-steps";
import type { ApproverMay } from "../lib/approver-time-off";
import { isIsoDate, shortDayText } from "../lib/days";
import {
  type CountedInRun,
  runsCountedIn,
  type DayCount,
} from "../lib/day-counts";
import { daysOffBesideText, type HeldTimeOff } from "../lib/days-off-beside";
import type { WorkerMay } from "../lib/own-time-off";
import { countsEveryDay, heldInMinutes, type Unit } from "../lib/unit-facts";
import { countedText } from "../lib/units";
import { daysText } from "../lib/policies";
import { daysSentence, spanDaysOf } from "../lib/day-lengths";
import {
  type CountedDay,
  countedTotal,
  countTimeOffIn,
  type EmployedDays,
  passedOverText,
  spanProblem,
  spanText,
  stateNames,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off";
import { useEditPreview } from "../lib/use-edit-preview";
import type { HistoryLine } from "../lib/time-off-history";
import {
  notCountedText,
  type OfferedType,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { countsAgainstNothingText } from "../lib/uncounted";
import { typeColour } from "../lib/type-colours";
import type { WorkingCalendar } from "../lib/working-days";
import { proposedLimitsOf } from "../lib/limits";
import { requirementChangesOf } from "../lib/requirements";
import { ApprovalSteps } from "./approval-steps";
import { BrokenLimits } from "./broken-limits";
import { CancelButton, CancelWithReason } from "./cancel-time-off";
import { StateBadge } from "./state-badge";
import { type OpenedWhatFor, WhatForDetail } from "./what-for-detail";
import { Choice, Field } from "./time-off-form";

export interface OpenedTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  days: number | null;
  unit: Unit;
  dayCount?: DayCount;
  countedRuns?: readonly CountedInRun[];
  counted?: CountedDay[];
  arrival?: string;
  occasion?: OpenedWhatFor;
  countsAgainstNothing?: boolean;
  colour: number;
  history: HistoryLine[];
  may?: WorkerMay;
  brokenLimits?: { line: string; agreed: boolean }[];
  scheduling?: OfferedType["scheduling"];
  open?: {
    soFar: number;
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

const datesText = (timeOff: OpenedTimeOff) =>
  timeOff.lastDay === null
    ? `From ${shortDayText(timeOff.firstDay)}, with no last day yet`
    : spanText({ ...timeOff, lastDay: timeOff.lastDay });

export function TimeOffDetail({
  timeOff,
  calendar,
  employed,
  standing,
  today,
  onClose,
  approver,
  arrival,
  onChangeWhatFor,
  steps = [],
  children,
}: {
  timeOff: OpenedTimeOff;
  calendar: WorkingCalendar;
  employed: EmployedDays;
  standing: readonly HeldTimeOff[];
  today: string;
  onClose: () => void;
  approver?: {
    may: ApproverMay;
    workerName: string;
    onOpen: (id: string) => void;
  };
  arrival?: { label: string; onOpen: () => void };
  onChangeWhatFor?: (() => void) | undefined;
  /** Its Approval steps, from `stepsShownOf`. */
  steps?: readonly StepShown[];
  children?: React.ReactNode;
}) {
  const [changing, setChanging] = useState(false);
  const [ending, setEnding] = useState(false);
  const { may } = timeOff;
  const isStanding = ["requested", "approved", "recorded"].includes(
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
  const daysOffBeside =
    timeOff.state === "requested" && !changing
      ? daysOffBesideText({
          counts: runsCountedIn(timeOff.countedRuns, timeOff),
          calendar,
          span: timeOff,
          employed,
          standing,
          own: timeOff.id,
          today,
          forApprover: approver !== undefined,
        })
      : undefined;
  const cancelling =
    isStanding && !changing && !ending && (may?.cancel || approver?.may.cancel)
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
                heldInMinutes(timeOff.unit) && counted
                  ? counted.reduce((total, { minutes }) => total + minutes, 0)
                  : timeOff.days,
                timeOff.unit,
              )
            : timeOff.open
              ? `${countedText(
                  heldInMinutes(timeOff.unit)
                    ? timeOff.open.soFarMinutes
                    : timeOff.open.soFar,
                  timeOff.unit,
                )} so far`
              : "counting so far"}
        </span>
      </p>
      {sentence && <p className="text-xs text-muted-foreground">{sentence}</p>}
      {daysOffBeside && <p>{daysOffBeside}</p>}
      {timeOff.countsAgainstNothing && <p>{countsAgainstNothingText}</p>}
      {isStanding && (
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
        <WhatForDetail occasion={timeOff.occasion} onChange={onChangeWhatFor} />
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
      {steps.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-medium">Who approves it</h3>
          <ApprovalSteps steps={steps} />
        </section>
      )}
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
                employed={employed}
                standing={standing}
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
          employed={employed}
          standing={standing}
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
          {isStanding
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

function ChangeDates({
  timeOff,
  giveBack,
  correcting = false,
  calendar,
  employed,
  standing,
  today,
  onDone,
}: {
  timeOff: OpenedTimeOff;
  giveBack: boolean;
  correcting?: boolean;
  calendar: WorkingCalendar;
  employed: EmployedDays;
  standing: readonly HeldTimeOff[];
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
    span && !problem ? countTimeOffIn(timeOff, calendar, span) : undefined;
  const changed =
    span !== undefined &&
    timeOff.lastDay !== null &&
    spanText(span) !== spanText({ ...timeOff, lastDay: timeOff.lastDay });
  const { working, editing } = useEditPreview(
    timeOff.state === "requested" && changed && counted && counted.total > 0
      ? { id: timeOff.id, firstDay, lastDay, half, from, to }
      : undefined,
  );
  const stepsThen =
    editing && editing.outcome !== "approved" ? editing.steps : undefined;
  const passedOver =
    everyDay && counted ? passedOverText(counted.passedOver) : undefined;
  // As the form says it of new Time off; not of giving days back, which
  // takes in no more.
  const daysOffBeside =
    counted && !giveBack
      ? daysOffBesideText({
          counts: runsCountedIn(timeOff.countedRuns, timeOff),
          calendar,
          span: { firstDay, lastDay },
          employed,
          standing,
          own: timeOff.id,
          today,
          forApprover: correcting,
        })
      : undefined;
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
              : working || editing?.outcome === "approved"
                ? "."
                : correcting || timeOff.state === "requested"
                  ? `. It stays ${stateNames[timeOff.state]}.`
                  : "."}
          </>
        ) : null}
      </p>
      {passedOver && (
        <p className="text-muted-foreground">{notCountedText(passedOver)}</p>
      )}
      {daysOffBeside && <p>{daysOffBeside}</p>}
      {brokenLimits.map((warning) => (
        <p
          key={warning}
          className="text-sm font-medium text-amber-700 dark:text-amber-400"
        >
          {warning}
        </p>
      ))}
      <Warnings lines={unbooks} />
      {editing?.outcome === "startsAgain" && (
        <Warnings lines={[startsAgainText(editing.noLongerCount)]} />
      )}
      {editing?.outcome === "approved" && counted && (
        <p role="status" className="font-medium">
          At {countedText(countedTotal(timeOff.unit, counted), timeOff.unit)} it
          needs no more approval, so saving it makes it Approved.
        </p>
      )}
      {stepsThen && (
        <section className="flex flex-col gap-2">
          <h3 className="font-medium">Who approves it then</h3>
          <ApprovalSteps steps={stepsThen} label="Who approves it then" />
        </section>
      )}
      {errors.form && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          type="submit"
          disabled={fetcher.state !== "idle" || working}
        >
          {giveBack ? "Give back" : "Save"}
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>
          Never mind
        </Button>
      </div>
    </fetcher.Form>
  );
}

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
    span && !problem ? countTimeOffIn(timeOff, calendar, span) : undefined;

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
