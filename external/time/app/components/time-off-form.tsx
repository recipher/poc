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
import { type ReactNode, useEffect, useId, useState } from "react";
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
import type { WorkingCalendar } from "../lib/working-days";
import { columnDaysOf, spanDaysOf } from "../lib/day-lengths";
import { NewArrivalFields, WhichArrival, WhoSees } from "./arrival-fields";
import {
  askingInRolling,
  fallsInText,
  overRollingText,
  startsNewText,
} from "../lib/rolling-asking";
import { DayColumns } from "./day-columns";
import { LeavesTable } from "./leaves-table";
import { WhatItsFor } from "./occasion-choice";

/** The days a form is for, as the calendar or its pickers give them. */
export interface TimeOffDraft {
  firstDay: string;
  lastDay: string;
}

/** What Time off is for, before anything of it is chosen. */
const nothingChosen = { typeId: "", which: "", caseName: "", date: "" };

/**
 * The one form for Time off, Leave and Absence alike: its days, given by
 * clicking the calendar or with the pickers, its Type grouped by Family,
 * and its Half days. Before it's sent it says what the days count and
 * what they pass over without counting, the days off that leave in
 * calendar days stops just short of, what it leaves of the Type's
 * Balance in the Leave year it falls in, in a sentence, or in each, in a
 * table (each pot's from and to while the Type has unexpired carried days
 * there, warning when some will still lapse; and of a Leave year with none, from
 * when there is), warning (never refusing) when it's more than is left,
 * then of each Limit of the Type's Scheduling rules it would break, judged
 * on the Block it makes with the Worker's Standing Time off (ADR 0099),
 * and whether it goes to an Approver or is
 * recorded straight away; its button follows the Type. Absence needing no
 * approval that has begun may be left with no last day ("I don't know
 * when I'll be back"), counted so far to today.
 * Its pickers offer no day outside the Worker's Start date and Leaving
 * date (`employed`).
 * Time's own, for My time off and Team's recording dialog alike: it posts
 * `intent` `add-time-off` to the page's action, and `onDone` once saved.
 * Recording for the Worker `recordingFor` names, as an Approver, Leave is
 * Approved as recorded, and it warns where the Worker couldn't have
 * entered it themself, further back than the Type's backdating limit.
 *
 * Of a Type counted per Rolling period (ADR 0103) it says what could be
 * taken on the first day, or, one running forward, how much falls in each
 * period and when it starts a new one, warning (never refusing) of its days over and of
 * leave already there it would put over.
 *
 * A Type counted per Arrival (ADRs 0083, 0084) asks "Which Arrival?",
 * offering the Worker's `arrivals` or a new one, whose kind, expected date
 * and number of children it takes, saying who will see it. In weeks it
 * takes a first day and a number of weeks, filling in the last day, which
 * can be changed, and has no Half days. It says what it counts, what that
 * leaves and the last day to take it, by the setting the Arrival fixed for
 * the Type or, until then, the Policy's, warning (never refusing) when it
 * goes over the Allowance or makes more Blocks than the setting expects,
 * and refuses days outside the Window, as the server does. An Arrival no
 * longer shown, once chosen, shows its details, for the Worker to put
 * right until its actual date is in and an Approver recording at any
 * time, saved with the request (`arrivalEdit`).
 *
 * A Type counted per Occasion (ADR 0103) asks what it's for (`WhatItsFor`),
 * among the Worker's `occasions` of that Type or something new, and counts
 * in the unit the one chosen fixed, or the Policy's: in weeks, as an
 * Arrival's. Once that's said, with its day for something new, it says what
 * the days leave of what's given for it, warning (never refusing) when
 * they're more, and points out Time off of the Type that counts against
 * nothing.
 */
export function TimeOffForm({
  types,
  calendar,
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
}: {
  types: readonly OfferedType[];
  /** The Worker's Working days, to count the days before they're sent. */
  calendar: WorkingCalendar;
  today: string;
  /** The Worker's Balances in the Leave years a request may fall in. */
  balances?: readonly Balance[];
  /** The Worker's Arrivals, for a Type counted per Arrival. */
  arrivals?: readonly ArrivalShown[];
  /** The Worker's Occasions, for a Type counted per Occasion. */
  occasions?: readonly OccasionShown[];
  /** The Worker's Start date and Leaving date, between which days are picked. */
  employed: EmployedDays;
  /** Their Standing Time off in the Leave years shown. */
  standing: readonly HeldTimeOff[];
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
  const [which, setWhich] = useState(
    () =>
      [...arrivals].reverse().find(({ shown }) => shown)?.id ??
      newArrivalChoice,
  );
  const [fresh, setFresh] = useState<ArrivalDraft>(emptyArrival);
  // Arrivals no longer shown, put right while they're chosen.
  const [edits, setEdits] = useState<Record<string, ArrivalDraft>>({});
  const [weeks, setWeeks] = useState("");
  // What it's for, for the Type it was said of: never carried to another.
  const [itsFor, setItsFor] = useState(nothingChosen);

  const { firstDay, lastDay } = draft;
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
  // What a new one would fix: with Cases, only once one is chosen.
  const freshSetting = type?.occasion?.find(
    (one) => (one.caseName ?? "") === caseName,
  );
  const occasion =
    type?.occasion && ofThisType.find(({ id }) => id === whichOccasion);
  // What it counts in: what its Arrival or Occasion fixed, else its Type's.
  const counts: CountedIn = setting ??
    occasion?.setting ??
    type ?? { unit: "days" };
  const { unit } = counts;
  const dayCount = dayCountOf(counts) ?? everyDayCounts;
  const inWeeks = unit === "weeks";
  // Counted in weeks or calendar days, it has no Half days.
  const everyDay = countsEveryDay(unit);
  // One no longer shown shows its details, for whoever may to put right.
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
  const counted =
    span && !problem ? countTimeOffIn(counts, calendar, span) : undefined;
  const passedOver = counted && passedOverText(counted.passedOver);
  const daysOffBeside =
    counted &&
    daysOffBesideText({
      // By date, as it may run from a closed Leave year into an open one.
      counts: runsCountedIn(
        counts === type ? type.countedRuns : undefined,
        counts,
      ),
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
  // Across Leave years, a row for each in place of its sentence.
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
  // What it does to its Type's Rolling periods, leave already there included.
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
  // What an amount for something that happened follows of the Worker.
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
  /** The last day `n` weeks from the first day fill in. */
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
  // The Limits of its Scheduling rules it would break, judged on its Block.
  const brokenLimits =
    span && !problem && type?.scheduling
      ? proposedLimitsOf({
          ...type.scheduling,
          proposed: span,
          calendar,
          today,
        })
      : [];
  // The Requirements it would meet, judged on its Block.
  const meets =
    span && !problem && type?.scheduling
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
                ? overRollingText(inRolling, type.family)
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
        {type && (
          <p className="text-muted-foreground">
            {recordingFor !== undefined
              ? type.approval
                ? "Approved as recorded."
                : "Recorded straight away."
              : enteredText(type.approval)}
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
        <Button
          type="submit"
          disabled={fetcher.state !== "idle" || refusal !== undefined}
        >
          {recordingFor !== undefined
            ? type?.family === "absence"
              ? "Record absence"
              : "Record leave"
            : type?.approval === false
              ? type.family === "leave"
                ? "Record leave"
                : "Report absence"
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
  options: [value: string, label: ReactNode][];
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="inline-flex flex-wrap rounded-md border p-0.5">
        {options.map(([option, label]) => (
          <label
            key={option}
            className={cn(
              // Centred both ways, so a one-line label sits level with
              // one that wraps.
              "flex flex-1 cursor-pointer items-center justify-center rounded px-2 py-1 text-center text-xs has-focus-visible:ring-2 has-focus-visible:ring-ring",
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
            {/* One flex item, so a label in parts still flows as text. */}
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
