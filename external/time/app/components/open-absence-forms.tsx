import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { useId, useState } from "react";

import { isIsoDate } from "../lib/days";
import { daysText } from "../lib/policies";
import {
  countTimeOffIn,
  emptyDayText,
  isEmptyDay,
  spanProblem,
  stateNames,
  type TimeOffSpan,
} from "../lib/time-off";
import { timeOffName } from "../lib/time-off-toasts";
import { toastFields } from "../lib/worker-toasts";
import { countsEveryDay } from "../lib/unit-facts";
import { useSavingFetcher } from "../lib/use-saving-fetcher";
import { countedText } from "../lib/units";
import type { WorkingCalendar } from "../lib/working-days";
import { Ends, Starts } from "./field";
import { FormError, HiddenFields } from "./form-parts";
import type { OpenedTimeOff } from "./time-off-detail";

/** Corrects the first day of Open Absence, as an Approver. */
export function CorrectOpenStart({
  timeOff,
  workerName,
  today,
  onDone,
}: {
  timeOff: OpenedTimeOff;
  workerName?: string | undefined;
  today: string;
  onDone: () => void;
}) {
  const id = useId();
  const { fetcher, form, errors, saving } = useSavingFetcher(onDone);
  const [firstDay, setFirstDay] = useState(timeOff.firstDay);
  const [from, setFrom] = useState(
    timeOff.startsAfternoon ? "afternoon" : "morning",
  );

  return (
    <fetcher.Form
      ref={form}
      method="post"
      noValidate
      aria-label="Correct first day"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="change-time-off" />
      <input type="hidden" name="id" value={timeOff.id} />
      <input type="hidden" name="open" value="on" />
      <HiddenFields
        fields={toastFields(
          "change",
          timeOffName(timeOff.typeName, workerName),
        )}
      />
      <FormField
        name="firstDay"
        id={`${id}-first`}
        label="First day"
        {...(errors.firstDay && { error: errors.firstDay })}
      >
        {(control) => (
          <DatePicker
            {...control}
            name="firstDay"
            value={firstDay}
            max={today}
            onValueChange={setFirstDay}
            required
          />
        )}
      </FormField>
      {!countsEveryDay(timeOff.unit) && (
        <Starts value={from} onChange={setFrom} />
      )}
      <p>It stays {stateNames[timeOff.state]}, with no last day.</p>
      <FormError>{errors.form}</FormError>
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={saving}>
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
  workerName,
  calendar,
  today,
  onDone,
}: {
  timeOff: OpenedTimeOff;
  workerName?: string | undefined;
  calendar: WorkingCalendar;
  today: string;
  onDone: () => void;
}) {
  const id = useId();
  const { fetcher, form, errors, saving } = useSavingFetcher(onDone);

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
  const counted =
    span && !spanProblem(span)
      ? countTimeOffIn(timeOff, calendar, span)
      : undefined;

  return (
    <fetcher.Form
      ref={form}
      method="post"
      noValidate
      aria-label="End Absence"
      className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3"
    >
      <input type="hidden" name="intent" value="end-time-off" />
      <HiddenFields
        fields={toastFields("end", timeOffName(timeOff.typeName, workerName))}
      />
      <input type="hidden" name="id" value={timeOff.id} />
      <FormField
        name="lastDay"
        id={`${id}-last`}
        label="Last day"
        {...(errors.lastDay && { error: errors.lastDay })}
      >
        {(control) => (
          <DatePicker
            {...control}
            name="lastDay"
            value={lastDay}
            min={timeOff.firstDay}
            onValueChange={setLastDay}
            required
          />
        )}
      </FormField>
      {!countsEveryDay(timeOff.unit) && (
        <Ends
          value={to}
          onChange={setTo}
          error={
            span && isEmptyDay(span)
              ? emptyDayText
              : to === "midday"
                ? errors.to
                : undefined
          }
        />
      )}
      <p aria-live="polite">
        {counted ? (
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
      <FormError>{errors.form}</FormError>
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={saving}>
          Save
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>
          Never mind
        </Button>
      </div>
    </fetcher.Form>
  );
}
