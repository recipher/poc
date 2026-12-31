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

import { Input } from "@poc/ui/components/input";

import {
  type CountedIn,
  runsCountedIn,
  dayCountOf,
  dayCountText,
  everyDayCounts,
} from "../lib/day-counts";
import {
  allowanceOf,
  arrivalLeavesOf,
  type ArrivalShown,
  arrivalWindowOf,
  mayEditArrival,
  fixedAllowanceOf,
  fixedWindowOf,
  outsideWindowOf,
  windowRefusalText,
} from "../lib/arrivals";
import { blocksOf } from "../lib/blocks";
import { proposedLimitsOf } from "../lib/limits";
import { requirementChangesOf } from "../lib/requirements";
import { countsEveryDay } from "../lib/unit-facts";
import { countedText } from "../lib/units";
import type { Balance } from "../lib/balances";
import { leavesOf } from "../lib/leaves";
import { leavesTableOf, leavesText } from "../lib/leaves-text";
import { daysOffBesideText, type HeldTimeOff } from "../lib/days-off-beside";
import { addDays, dayNumber, isIsoDate, shortDayText } from "../lib/days";
import { families, familyNames } from "../lib/policies";
import {
  countedTotal,
  countTimeOffIn,
  type EmployedDays,
  earliestFirstDay,
  mayBeOpen,
  passedOverText,
  spanProblem,
  type TimeOffSpan,
} from "../lib/time-off";
import {
  type ArrivalDraft,
  defaultTypeOf,
  arrivalDraftOf,
  arrivalFactsOf,
  emptyArrival,
  enteredText,
  newArrivalChoice,
  newOccasionChoice,
  notCountedText,
  offeredTypeText,
  type OfferedType,
  type TimeOffField,
  type TimeOffFormResult,
} from "../lib/time-off-forms";
import { occasionYetToMake, occasionLeavesOf } from "../lib/occasion-figures";
import type { OccasionShown } from "../lib/occasions";
import { uncountedText } from "../lib/uncounted";
import { useCalendarFor } from "../lib/use-calendar-for";
import type { WorkingCalendar } from "../lib/working-days";
import { columnDaysOf, spanDaysOf } from "../lib/day-lengths";
import { NewArrivalFields, WhichArrival, WhoSees } from "./arrival-fields";
import {
  askingInRolling,
  fallsInText,
  overRollingText,
  startsNewText,
} from "../lib/rolling-asking";
import { type ApprovalStep, stepsToSend } from "../lib/approval-steps";
import { ApprovalSteps } from "./approval-steps";
import { DayColumns } from "./day-columns";
import { Choice, Field } from "./field";
import { LeavesTable } from "./leaves-table";
import { RecordingApproval, type RecordingSteps } from "./recording-approval";
import { WhatItsFor } from "./occasion-choice";

export interface TimeOffDraft {
  firstDay: string;
  lastDay: string;
}

/** What the form starts with, where it isn't for the User to choose. */
export interface TimeOffStart {
  typeId: string;
  startsAfternoon: boolean;
  endsMorning: boolean;
  arrivalId: string | null;
  occasionId: string | null;
}

const nothingChosen = { typeId: "", which: "", caseName: "", date: "" };

export function TimeOffForm({
  types,
  calendar: loadedCalendar,
  today,
  balances = [],
  arrivals = [],
  occasions = [],
  employed,
  standing,
  draft,
  onDraftChange,
  onDone,
  onCancel,
  recordingFor,
  toFollow,
  recordingSteps,
  start,
}: {
  types: readonly OfferedType[];
  calendar: WorkingCalendar;
  today: string;
  balances?: readonly Balance[];
  arrivals?: readonly ArrivalShown[];
  occasions?: readonly OccasionShown[];
  employed: EmployedDays;
  standing: readonly HeldTimeOff[];
  draft: TimeOffDraft;
  onDraftChange: (draft: TimeOffDraft) => void;
  onDone: () => void;
  onCancel: () => void;
  recordingFor?: string;
  /** The Approval steps a request sent now is to pass, whatever it's for. */
  toFollow?: readonly ApprovalStep[];
  recordingSteps?: RecordingSteps | undefined;
  start?: TimeOffStart | undefined;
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

  const [chosenType, setChosenType] = useState(start?.typeId);
  const type =
    types.find(({ id }) => id === chosenType) ??
    defaultTypeOf(types, draft.firstDay, today);
  const [half, setHalf] = useState(
    start?.startsAfternoon
      ? "afternoon"
      : start?.endsMorning
        ? "morning"
        : "all",
  );
  const [from, setFrom] = useState(
    start?.startsAfternoon ? "afternoon" : "morning",
  );
  const [to, setTo] = useState(start?.endsMorning ? "midday" : "end");
  const [openChosen, setOpenChosen] = useState(false);
  const [which, setWhich] = useState(
    () =>
      start?.arrivalId ??
      [...arrivals].reverse().find(({ shown }) => shown)?.id ??
      newArrivalChoice,
  );
  const [fresh, setFresh] = useState<ArrivalDraft>(emptyArrival);
  const [edits, setEdits] = useState<Record<string, ArrivalDraft>>({});
  const [weeks, setWeeks] = useState("");
  // What it's for, for the Type it was said of: never carried to another.
  const [itsFor, setItsFor] = useState(() =>
    start?.occasionId
      ? { ...nothingChosen, typeId: start.typeId, which: start.occasionId }
      : nothingChosen,
  );

  const { firstDay, lastDay } = draft;
  const { calendar, loading } = useCalendarFor(loadedCalendar, draft);
  const perArrival = type?.arrival;
  const arrival =
    perArrival && which !== newArrivalChoice
      ? arrivals.find(({ id }) => id === which)
      : undefined;
  const fixed = arrival?.types.find(({ typeId }) => typeId === type?.id);
  const setting = fixed?.setting ?? perArrival;
  const ofThisType = occasions.filter(({ typeId }) => typeId === type?.id);
  const {
    which: whichOccasion,
    caseName,
    date: occasionDate,
  } = itsFor.typeId === type?.id ? itsFor : nothingChosen;
  const chooseItsFor = (to: Partial<typeof nothingChosen>) =>
    setItsFor({
      which: whichOccasion,
      caseName,
      date: occasionDate,
      ...to,
      typeId: type?.id ?? "",
    });
  const freshSetting = type?.occasion?.find(
    (one) => (one.caseName ?? "") === caseName,
  );
  const occasion =
    type?.occasion && ofThisType.find(({ id }) => id === whichOccasion);
  const counts: CountedIn = setting ??
    occasion?.setting ??
    type ?? { unit: "days" };
  const { unit } = counts;
  const dayCount = dayCountOf(counts) ?? everyDayCounts;
  const inWeeks = unit === "weeks";
  const everyDay = countsEveryDay(unit);
  const hidden = arrival && !arrival.shown ? arrival : undefined;
  const mayEdit =
    hidden !== undefined &&
    mayEditArrival(
      hidden,
      recordingFor === undefined ? "worker" : "approver",
      false,
    );
  const editDraft = hidden && (edits[hidden.id] ?? arrivalDraftOf(hidden));
  const edited = mayEdit && editDraft ? arrivalFactsOf(editDraft) : undefined;
  const arrivalDates = edited ??
    arrival ?? {
      expectedDate: fresh.expectedDate,
      actualDate: null,
    };
  const window =
    setting && isIsoDate(arrivalDates.expectedDate)
      ? fixed
        ? fixedWindowOf(arrivalDates, fixed)
        : arrivalWindowOf(arrivalDates, setting)
      : undefined;
  const children =
    edited?.children ?? arrival?.children ?? Number(fresh.children);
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
          startsAfternoon: !everyDay && from === "afternoon",
          endsMorning: false,
        }
      : everyDay
        ? { firstDay, lastDay, startsAfternoon: false, endsMorning: false }
        : {
            firstDay,
            lastDay,
            startsAfternoon: oneDay
              ? half === "afternoon"
              : from === "afternoon",
            endsMorning: oneDay ? half === "morning" : to === "midday",
          };
  const problem = span && spanProblem(span);
  const countable = span && !problem && !loading;
  const counted = countable
    ? countTimeOffIn(counts, calendar, span)
    : undefined;
  const passedOver = counted && passedOverText(counted.passedOver);
  // By date, as it may run from a closed Leave year into an open one.
  const countsByDate = runsCountedIn(
    counts === type ? type.countedRuns : undefined,
    counts,
  );
  // As the write counts it, and by the rule it then follows.
  const days = countable
    ? countTimeOffIn(countsByDate, calendar, span).total
    : 0;
  const steps =
    type?.approval && toFollow && days > 0
      ? stepsToSend({ steps: toFollow, typeId: type.id, days })
      : [];
  const daysOffBeside =
    counted &&
    daysOffBesideText({
      counts: countsByDate,
      calendar,
      span: { firstDay, lastDay: open ? null : lastDay },
      employed,
      standing,
      today,
      forApprover: recordingFor !== undefined,
    });
  const leavesEach =
    counted && type && !perArrival
      ? leavesOf(balances, type.id, counted.days)
      : [];
  const toWhom = { forApprover: recordingFor !== undefined };
  const leaves = type && leavesText(type.name, leavesEach, toWhom);
  const table =
    type && leavesEach.length > 1
      ? leavesTableOf(type.name, leavesEach, toWhom)
      : undefined;
  const outsideWindow =
    span && window ? outsideWindowOf(span, window) : undefined;
  const refusal =
    outsideWindow && window && type
      ? windowRefusalText(type.name, window, outsideWindow)
      : undefined;
  const arrivalLeaves =
    counted && span && setting && window && type && !refusal
      ? arrivalLeavesOf({
          typeName: type.name,
          unit: setting.unit,
          allowance: fixed
            ? fixedAllowanceOf(fixed, children)
            : allowanceOf(setting, children > 0 ? children : 1),
          mostBlocks: setting.mostBlocks,
          counted: fixed?.counted ?? 0,
          asking: counted.total,
          blocks: blocksOf([...(fixed?.standing ?? []), span], calendar).length,
          window,
        })
      : undefined;
  const inRolling =
    counted && type?.rolling
      ? askingInRolling({
          rolling: type.rolling,
          asked: counted.days,
          from: firstDay,
          patterns: calendar.patterns ?? [],
          today,
        })
      : undefined;
  const countedWords = (total: number) => countedText(total, unit);
  const total = counted && countedTotal(unit, counted);
  const occasionWorker = {
    startDate: employed.startDate,
    patterns: calendar.patterns ?? [],
    calendar,
    today,
  };
  const isNewOccasion =
    ofThisType.length === 0 || whichOccasion === newOccasionChoice;
  const countedOccasion =
    occasion ??
    (freshSetting && isNewOccasion && isIsoDate(occasionDate)
      ? occasionYetToMake(occasionDate, freshSetting)
      : undefined);
  const occasionLeaves =
    countedOccasion && counted && span
      ? occasionLeavesOf(
          countedOccasion,
          { span, days: counted.days },
          occasionWorker,
        )
      : undefined;
  const columns =
    counted && span && !everyDay && !open
      ? columnDaysOf(calendar, spanDaysOf(calendar, span, counted.days))
      : undefined;
  const fromWeeks = (first: string, n: string) =>
    Number(n) > 0 && isIsoDate(first) ? addDays(first, 7 * Number(n) - 1) : "";
  const spanDays =
    isIsoDate(firstDay) && isIsoDate(lastDay) && lastDay >= firstDay
      ? dayNumber(lastDay) - dayNumber(firstDay) + 1
      : 0;
  const shownWeeks =
    spanDays > 0 ? (spanDays % 7 === 0 ? String(spanDays / 7) : "") : weeks;
  const earliest =
    recordingFor !== undefined && type
      ? earliestFirstDay(type.backdating, today)
      : undefined;
  const brokenLimits =
    countable && type?.scheduling
      ? proposedLimitsOf({
          ...type.scheduling,
          proposed: span,
          calendar,
          today,
        })
      : [];
  const meets =
    countable && type?.scheduling
      ? requirementChangesOf({
          ...type.scheduling,
          calendar,
          today,
          adding: span,
        }).meets
      : [];
  const backdated =
    earliest !== undefined && isIsoDate(firstDay) && firstDay < earliest
      ? `${recordingFor} couldn’t have entered this themself: ${type!.name} can’t start before ${shortDayText(earliest)}.`
      : undefined;

  if (types.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {recordingFor === undefined ? "Your" : "Their"} Policy offers no Types
        of Time off yet.
      </p>
    );
  }

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Time off"
      // No wider than its dialog: many days' columns scroll inside it.
      className="flex min-w-0 flex-col gap-4"
    >
      <input type="hidden" name="intent" value="add-time-off" />
      <div
        className={cn(
          "grid gap-3",
          inWeeks && !open ? "grid-cols-[1fr_5rem_1fr]" : "grid-cols-2",
        )}
      >
        <Field id={`${id}-first`} label="First day" error={errors.firstDay}>
          <DatePicker
            id={`${id}-first`}
            name="firstDay"
            value={firstDay}
            min={employed.startDate}
            max={employed.leavingDate ?? undefined}
            onValueChange={(value) =>
              onDraftChange({
                firstDay: value,
                lastDay:
                  inWeeks && (spanDays > 0 || Number(weeks) > 0)
                    ? spanDays > 0
                      ? addDays(value, spanDays - 1)
                      : fromWeeks(value, weeks)
                    : lastDay === "" || lastDay < value
                      ? value
                      : lastDay,
              })
            }
            required
            aria-invalid={errors.firstDay ? true : undefined}
          />
        </Field>
        {inWeeks && !open && (
          <Field id={`${id}-weeks`} label="Weeks">
            <Input
              id={`${id}-weeks`}
              type="number"
              min={1}
              placeholder={spanDays > 0 ? "–" : ""}
              value={shownWeeks}
              onChange={(event) => {
                setWeeks(event.target.value);
                const last = fromWeeks(firstDay, event.target.value);
                if (last) onDraftChange({ firstDay, lastDay: last });
              }}
            />
          </Field>
        )}
        {!open && (
          <Field id={`${id}-last`} label="Last day" error={errors.lastDay}>
            <DatePicker
              id={`${id}-last`}
              name="lastDay"
              value={lastDay}
              min={firstDay || employed.startDate}
              max={employed.leavingDate ?? undefined}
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
                      {offeredTypeText(type)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              );
            })}
          </SelectContent>
        </Select>
      </Field>
      {perArrival && (
        <>
          <WhichArrival
            arrivals={arrivals}
            value={which}
            onChange={setWhich}
            error={errors.arrival}
          />
          {which === newArrivalChoice && (
            <>
              <NewArrivalFields
                id={id}
                value={fresh}
                onChange={setFresh}
                errors={errors}
              />
              <WhoSees recordingFor={recordingFor} />
            </>
          )}
          {hidden && editDraft && mayEdit && (
            <>
              <input type="hidden" name="arrivalEdit" value="on" />
              <NewArrivalFields
                id={id}
                value={editDraft}
                onChange={(draft) =>
                  setEdits((all) => ({ ...all, [hidden.id]: draft }))
                }
                errors={errors}
                actualMax={today}
              />
            </>
          )}
          {hidden && !mayEdit && (
            <p className="text-sm text-muted-foreground">
              Its date is in, so only an Approver can change its details.
            </p>
          )}
        </>
      )}
      {type?.occasion && (
        <WhatItsFor
          occasions={ofThisType}
          worker={occasionWorker}
          which={whichOccasion}
          onWhich={(which) => chooseItsFor({ which })}
          fresh={type.occasion}
          caseName={caseName}
          onCaseName={(caseName) => chooseItsFor({ caseName })}
          date={occasionDate}
          onDate={(date) => chooseItsFor({ date })}
          errors={errors}
          recordingFor={recordingFor}
        />
      )}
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
      {everyDay ? null : open ? (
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
              Counts <strong>{countedWords(total ?? 0)}</strong>
              {everyDay && !open
                ? dayCount.days === "every"
                  ? ", weekends and Holidays included"
                  : `, ${dayCountText(dayCount)}`
                : open
                  ? ` so far, growing each ${everyDay ? (dayCount.days === "every" ? "" : "counted ") : "Working "}day until ${recordingFor === undefined ? "you end it" : "it’s ended"}`
                  : counted.total === 0 && ": it has no Working days"}
            </p>
            {columns && type && (
              <DayColumns
                days={columns}
                unit={unit}
                colour={type.colour ?? 0}
              />
            )}
            {passedOver && (
              <p className="text-muted-foreground">
                {notCountedText(passedOver)}
              </p>
            )}
            {daysOffBeside && <p>{daysOffBeside}</p>}
            {refusal && (
              <p role="alert" className="font-medium text-destructive">
                {refusal}
              </p>
            )}
            {arrivalLeaves?.leaves.map((sentence) => (
              <p key={sentence} className="text-muted-foreground">
                {sentence}
              </p>
            ))}
            {occasionLeaves?.leaves.map((sentence) => (
              <p key={sentence} className="text-muted-foreground">
                {sentence}
              </p>
            ))}
            {inRolling &&
              [...fallsInText(inRolling), ...startsNewText(inRolling)].map(
                (sentence) => (
                  <p key={sentence} className="text-muted-foreground">
                    {sentence}
                  </p>
                ),
              )}
            {table && <LeavesTable rows={table.rows} />}
            {(table?.beneath ?? leaves?.leaves)?.map((sentence) => (
              <p key={sentence} className="text-muted-foreground">
                {sentence}
              </p>
            ))}
            {meets.map((sentence) => (
              <p key={sentence} className="text-muted-foreground">
                {sentence}
              </p>
            ))}
            {[
              ...(backdated ? [backdated] : []),
              ...(leaves?.warnings ?? []),
              ...(arrivalLeaves?.warnings ?? []),
              ...(occasionLeaves?.warnings ?? []),
              ...(type?.uncounted
                ? [uncountedText(type.name, type.uncounted)]
                : []),
              ...(inRolling && type
                ? overRollingText(inRolling, familyNames[type.family])
                : []),
              ...brokenLimits,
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
        {type && !(recordingFor !== undefined && type.approval) && (
          <p className="text-muted-foreground">
            {recordingFor !== undefined
              ? "Recorded straight away."
              : enteredText(type.approval)}
          </p>
        )}
      </section>
      {steps.length > 0 && (
        <section className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3 text-sm">
          <h3 className="font-medium">Who approves it</h3>
          <ApprovalSteps steps={steps} />
        </section>
      )}
      {recordingSteps && type?.approval && days > 0 && (
        <RecordingApproval
          steps={recordingSteps}
          typeId={type.id}
          days={days}
          workerName={recordingFor ?? "The Worker"}
          error={errors.reason}
        />
      )}
      {errors.form && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            fetcher.state !== "idle" || loading || refusal !== undefined
          }
        >
          {recordingFor !== undefined
            ? type?.family === "absence"
              ? "Record Absence"
              : "Record Leave"
            : type?.approval === false
              ? type.family === "leave"
                ? "Record Leave"
                : "Report Absence"
              : "Request Leave"}
        </Button>
      </div>
    </fetcher.Form>
  );
}
