import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useId, useState } from "react";
import { useFetcher } from "react-router";

import { type Balance, leavesOf, leavesText } from "../lib/balances";
import { isIsoDate, shortDayText } from "../lib/days";
import { daysText, families, familyNames } from "../lib/policies";
import {
  countTimeOff,
  type EmployedDays,
  earliestFirstDay,
  mayBeOpen,
  passedOverText,
  spanProblem,
  type TimeOffSpan,
} from "../lib/time-off";
import {
  defaultTypeOf,
  type OfferedType,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import type { WorkingCalendar } from "../lib/working-days";

/** The days a form is for, as the calendar or its pickers give them. */
export interface TimeOffDraft {
  firstDay: string;
  lastDay: string;
}

/**
 * The one form for Time off, Leave and Absence alike: its days, given by
 * clicking the calendar or with the pickers, its Type grouped by Family,
 * and its Half days. Before it's sent it says what the days count and
 * what they pass over without counting, what it leaves of the Type's
 * Balance in each Leave year it falls in (each pot's from and to while
 * the Type has unexpired carried days there, warning when some will
 * still lapse), warning (never refusing) when it's more than is left,
 * and whether it goes to an Approver or is
 * recorded straight away; its button follows the Type. Absence needing no
 * approval that has begun may be left with no last day ("I don't know
 * when I'll be back"), counted so far to today.
 * Given the Worker's Start date and Leaving date (`employed`), its
 * pickers offer no day outside them.
 * Time's own, for My time off and Team's recording dialog alike: it posts
 * `intent` `add-time-off` to the page's action, and `onDone` once saved.
 * Recording for the Worker `recordingFor` names, as an Approver, Leave is
 * Approved as recorded, and it warns where the Worker couldn't have
 * entered it themself, further back than the Type's backdating limit.
 */
export function TimeOffForm({
  types,
  calendar,
  today,
  balances = [],
  employed,
  draft,
  onDraftChange,
  onDone,
  onCancel,
  recordingFor,
}: {
  types: readonly OfferedType[];
  /** The Worker's Working days, to count the days before they're sent. */
  calendar: WorkingCalendar;
  today: string;
  /** The Worker's Balances in the Leave years a request may fall in. */
  balances?: readonly Balance[];
  /** The Worker's Start date and Leaving date, between which days are picked. */
  employed?: EmployedDays;
  draft: TimeOffDraft;
  onDraftChange: (draft: TimeOffDraft) => void;
  onDone: () => void;
  onCancel: () => void;
  /** The Worker's name, when an Approver records Time off for them. */
  recordingFor?: string;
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

  const [chosenType, setChosenType] = useState<string>();
  const type =
    types.find(({ id }) => id === chosenType) ??
    defaultTypeOf(types, draft.firstDay, today);
  const [half, setHalf] = useState("all");
  const [from, setFrom] = useState("morning");
  const [to, setTo] = useState("end");
  const [openChosen, setOpenChosen] = useState(false);

  const { firstDay, lastDay } = draft;
  const openOffered =
    type !== undefined &&
    isIsoDate(firstDay) &&
    mayBeOpen(type.approval, firstDay, today);
  const open = openOffered && openChosen;
  const datesGiven = isIsoDate(firstDay) && (open || isIsoDate(lastDay));
  const oneDay = !open && datesGiven && firstDay === lastDay;
  const span: TimeOffSpan | undefined = !datesGiven
    ? undefined
    : open
      ? {
          firstDay,
          lastDay: today,
          startsAfternoon: from === "afternoon",
          endsMorning: false,
        }
      : {
          firstDay,
          lastDay,
          startsAfternoon: oneDay ? half === "afternoon" : from === "afternoon",
          endsMorning: oneDay ? half === "morning" : to === "midday",
        };
  const problem = span && spanProblem(span);
  const counted = span && !problem ? countTimeOff(calendar, span) : undefined;
  const passedOver = counted && passedOverText(counted.passedOver);
  const leaves =
    counted && type
      ? leavesText(type.name, leavesOf(balances, type.id, counted.days))
      : undefined;
  const earliest =
    recordingFor !== undefined && type
      ? earliestFirstDay(type.backdating, today)
      : undefined;
  const backdated =
    earliest !== undefined && isIsoDate(firstDay) && firstDay < earliest
      ? `${recordingFor} couldn’t have entered this themself: ${type!.name} can’t start before ${shortDayText(earliest)}.`
      : undefined;

  if (types.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {recordingFor === undefined ? "Your" : "Their"} Policy offers no Types
        of time off yet.
      </p>
    );
  }

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Time off"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="add-time-off" />
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${id}-first`} label="First day" error={errors.firstDay}>
          <DatePicker
            id={`${id}-first`}
            name="firstDay"
            value={firstDay}
            min={employed?.startDate}
            max={employed?.leavingDate ?? undefined}
            onValueChange={(value) =>
              onDraftChange({
                firstDay: value,
                lastDay: lastDay === "" || lastDay < value ? value : lastDay,
              })
            }
            required
            aria-invalid={errors.firstDay ? true : undefined}
          />
        </Field>
        {!open && (
          <Field id={`${id}-last`} label="Last day" error={errors.lastDay}>
            <DatePicker
              id={`${id}-last`}
              name="lastDay"
              value={lastDay}
              min={firstDay || employed?.startDate}
              max={employed?.leavingDate ?? undefined}
              onValueChange={(value) =>
                onDraftChange({ firstDay, lastDay: value })
              }
              required
              aria-invalid={errors.lastDay ? true : undefined}
            />
          </Field>
        )}
      </div>
      <Field id={`${id}-type`} label="Type" error={errors.typeId}>
        <input type="hidden" name="typeId" value={type?.id ?? ""} />
        <Select value={type?.id ?? ""} onValueChange={setChosenType}>
          <SelectTrigger
            id={`${id}-type`}
            className="w-full"
            aria-invalid={errors.typeId ? true : undefined}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {families.map((family) => {
              const ofFamily = types.filter((type) => type.family === family);
              return ofFamily.length === 0 ? null : (
                <SelectGroup key={family}>
                  <SelectLabel>{familyNames[family]}</SelectLabel>
                  {ofFamily.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              );
            })}
          </SelectContent>
        </Select>
      </Field>
      {openOffered && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="open"
            checked={openChosen}
            onChange={(event) => setOpenChosen(event.target.checked)}
          />
          {recordingFor === undefined
            ? "I don’t know when I’ll be back"
            : "They don’t know when they’ll be back"}
        </label>
      )}
      {open ? (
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
      ) : oneDay ? (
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
      <section
        aria-label="What it counts"
        className="flex flex-col gap-1 text-sm"
      >
        {problem ? (
          <p className="text-destructive">{problem}</p>
        ) : counted ? (
          <>
            <p>
              Counts <strong>{daysText(counted.total)}</strong>
              {open
                ? ` so far, growing each Working day until ${recordingFor === undefined ? "you end it" : "it’s ended"}`
                : counted.total === 0 && ": it has no Working days"}
            </p>
            {passedOver && (
              <p className="text-muted-foreground">Not counted: {passedOver}</p>
            )}
            {leaves?.leaves.map((sentence) => (
              <p key={sentence} className="text-muted-foreground">
                {sentence}
              </p>
            ))}
            {[
              ...(backdated ? [backdated] : []),
              ...(leaves?.warnings ?? []),
            ].map((warning) => (
              <p
                key={warning}
                className="font-medium text-amber-700 dark:text-amber-400"
              >
                {warning}
              </p>
            ))}
          </>
        ) : (
          <p className="text-muted-foreground">
            Click a first and a last day on the calendar, or pick them here.
          </p>
        )}
        {type && (
          <p className="text-muted-foreground">
            {recordingFor !== undefined
              ? type.approval
                ? "Approved as recorded."
                : "Recorded straight away."
              : type.approval
                ? "Goes to an Approver to approve or decline."
                : "Recorded straight away: nobody needs to approve it."}
          </p>
        )}
      </section>
      {errors.form && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={fetcher.state !== "idle"}>
          {recordingFor !== undefined
            ? type?.family === "absence"
              ? "Record absence"
              : "Record leave"
            : type?.approval === false
              ? "Report absence"
              : "Request leave"}
        </Button>
      </div>
    </fetcher.Form>
  );
}

/** A labelled field with its error beneath. */
export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** A choice of one, as radio buttons drawn as a segmented control. */
export function Choice({
  name,
  legend,
  value,
  onChange,
  options,
}: {
  name: string;
  legend: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: string][];
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="inline-flex flex-wrap rounded-md border p-0.5">
        {options.map(([option, label]) => (
          <label
            key={option}
            className={cn(
              "flex-1 cursor-pointer rounded px-2 py-1 text-center text-xs has-focus-visible:ring-2 has-focus-visible:ring-ring",
              value === option && "bg-primary text-primary-foreground",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
