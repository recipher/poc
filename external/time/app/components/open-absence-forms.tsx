import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { useEffect, useId, useState } from "react";
import { useFetcher } from "react-router";

import { isIsoDate } from "../lib/days";
import { daysText } from "../lib/policies";
import {
  countTimeOffIn,
  spanProblem,
  stateNames,
  type TimeOffSpan,
} from "../lib/time-off";
import type { TimeOffField, TimeOffFormResult } from "../lib/time-off-forms";
import { countsEveryDay } from "../lib/unit-facts";
import { countedText } from "../lib/units";
import type { WorkingCalendar } from "../lib/working-days";
import { Choice, Field } from "./field";
import type { OpenedTimeOff } from "./time-off-detail";

/** Corrects the first day of Open Absence, as an Approver. */
export function CorrectOpenStart({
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

/** Gives Open Absence its last day. */
export function EndAbsence({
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
      aria-label="End Absence"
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
