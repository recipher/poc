import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { type Country, countryName } from "@poc/ui/lib/countries";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useFetcher } from "react-router";

import { type Entitlement, yearlyJoins } from "../lib/balances";
import { useDialogForm } from "../lib/dialog-form";
import { signedText } from "../lib/entitlement-text";
import type { TypeEntitlement } from "../lib/entitlements";
import {
  leaveYearAfter,
  type LeaveYearBounds,
  leaveYearHolding,
  type WorkerLeaveYears,
} from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";
import { inText } from "../lib/place-names";
import { amountText, type LeaveYearUnit } from "../lib/policies";
import type { PolicyFormResult } from "../lib/policy-forms";
import { countsEveryDay, heldInMinutes, partsOfOne } from "../lib/unit-facts";
import {
  type ListedYearlyAddition,
  noEnd,
  yearlyAmountTyped,
} from "../lib/yearly-additions";
import { HoursAndMinutes } from "./hours-and-minutes";
import {
  AmberNote,
  Buttons,
  FormDialog,
  FormError,
  HiddenFields,
} from "./policy-dialogs/dialog-parts";

/** What giving a Worker a Yearly addition needs beyond an Adjustment. */
export interface YearlyGiving {
  /** The one they're in, which it's kept for. */
  country: Country;
  leaveYears: WorkerLeaveYears;
}

/** Enough for a child born this Leave year to grow up, and for most of a career. */
const yearsOffered = 40;

/** How long typing must have stopped before the server is asked, in ms. */
const settled = 400;

function yearsFrom(years: WorkerLeaveYears, first: LeaveYearBounds) {
  const offered = [first];
  while (offered.length < yearsOffered) {
    offered.push(leaveYearAfter(years, offered.at(-1)!).bounds);
  }
  return offered;
}

/**
 * What the form's `fields` would bring the Entitlement to, by the action's
 * `intent`, which writes nothing: only the server knows all that cuts it with
 * the Allowance. Nothing is asked without `fields`.
 */
function useYearlyPreview(
  intent: string,
  fields: Record<string, string> | undefined,
) {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked = fields && JSON.stringify(fields);
  useEffect(() => {
    if (asked === undefined) return;
    const waiting = setTimeout(
      () =>
        void submit(
          {
            ...(JSON.parse(asked) as Record<string, string>),
            intent,
            asked,
          },
          { method: "post" },
        ),
      settled,
    );
    return () => clearTimeout(waiting);
  }, [asked, intent, submit]);
  // Only what was asked last, not what's still to be asked.
  const found = data && "ok" in data ? data.yearly : undefined;
  return state === "idle" && found?.asked === asked ? found : undefined;
}

/** What's typed of one, its fields ready to be asked about once it can be. */
function useYearlyFields(
  unit: LeaveYearUnit,
  initial: {
    /** None for one still to be typed. */
    amount?: number;
    firstYear: string;
    lastYear: string;
    reason: string;
  },
) {
  const { amount } = initial;
  const inHours = heldInMinutes(unit);
  const [typed, setTyped] = useState({
    days: amount === undefined || inHours ? "" : String(amount),
    hours:
      amount === undefined || !inHours ? "" : String(Math.floor(amount / 60)),
    minutes: amount === undefined || !inHours ? "" : String(amount % 60),
    firstYear: initial.firstYear,
    lastYear: initial.lastYear,
    reason: initial.reason,
  });
  const { days, hours, minutes, firstYear, lastYear } = typed;
  return {
    typed,
    set: (field: keyof typeof typed) => (value: string) =>
      setTyped((now) => ({ ...now, [field]: value })),
    asked:
      yearlyAmountTyped(unit, typed) === undefined || typed.lastYear === ""
        ? undefined
        : // Not its reason, which changes no figure.
          { days, hours, minutes, firstYear, lastYear },
  };
}

const yearOptions = (years: readonly LeaveYearBounds[]) =>
  years.map((bounds) => (
    <option key={bounds.start} value={bounds.start}>
      {leaveYearDatesText(bounds)}
    </option>
  ));

/** The amount, first and last Leave years, and reason of one, given or changed. */
function YearlyFields({
  workerName,
  unit,
  firstYears,
  lastYears,
  fields: { typed, set },
  errors,
}: {
  workerName: string;
  unit: LeaveYearUnit;
  firstYears: readonly LeaveYearBounds[];
  lastYears: readonly LeaveYearBounds[];
  fields: ReturnType<typeof useYearlyFields>;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
  const everyDay = countsEveryDay(unit);
  return (
    <>
      {heldInMinutes(unit) ? (
        <HoursAndMinutes
          legend="Amount a Leave year"
          hours={[typed.hours, set("hours")]}
          minutes={[typed.minutes, set("minutes")]}
          hint="Added to the Allowance"
          error={errors.hours}
        />
      ) : (
        <FormField
          name="days"
          id={`${id}-days`}
          label={everyDay ? "Calendar days a Leave year" : "Days a Leave year"}
          hint={`Added to the Allowance, in ${everyDay ? "whole calendar" : "half"} days`}
          error={errors.days}
        >
          {(control) => (
            <Input
              {...control}
              name="days"
              type="number"
              min={0}
              step={1 / partsOfOne(unit)}
              className="w-32"
              value={typed.days}
              onChange={(event) => set("days")(event.target.value)}
            />
          )}
        </FormField>
      )}
      <FormField
        name="firstYear"
        id={`${id}-first`}
        label="First Leave year"
        hint="It counts for the whole of it, even one that has started"
        error={errors.firstYear}
      >
        {(control) => (
          <select
            {...control}
            name="firstYear"
            className={selectClass}
            value={typed.firstYear}
            onChange={(event) => set("firstYear")(event.target.value)}
          >
            {yearOptions(firstYears)}
          </select>
        )}
      </FormField>
      <FormField
        name="lastYear"
        id={`${id}-last`}
        label="Last Leave year"
        hint="It stops by itself when this one ends"
        error={errors.lastYear}
      >
        {(control) => (
          <select
            {...control}
            name="lastYear"
            className={selectClass}
            value={typed.lastYear}
            onChange={(event) => set("lastYear")(event.target.value)}
          >
            <option value="">Choose one, or no end</option>
            <option value={noEnd}>No end</option>
            {yearOptions(lastYears)}
          </select>
        )}
      </FormField>
      <FormField
        name="reason"
        id={`${id}-reason`}
        label="Reason"
        hint={`${workerName} reads it. Don’t name a child or a health condition: “Extra days by law” is enough`}
        error={errors.reason}
      >
        {(control) => (
          <Textarea
            {...control}
            name="reason"
            value={typed.reason}
            onChange={(event) => set("reason")(event.target.value)}
          />
        )}
      </FormField>
    </>
  );
}

/** A Leave year's Entitlement, and what it would come to. */
function YearSoFar({
  label,
  days,
  unit,
  after,
  children,
}: {
  label: string;
  days: number;
  unit: LeaveYearUnit;
  after: number | undefined;
  children?: ReactNode;
}) {
  return (
    <li className="py-1.5">
      <span className="flex items-baseline justify-between gap-4">
        <span>{label}</span>
        <span className="text-right whitespace-nowrap tabular-nums">
          <span>{amountText(days, unit)}</span>
          {after !== undefined && (
            <>
              {" "}
              →{" "}
              <strong className="font-medium">{amountText(after, unit)}</strong>
            </>
          )}
        </span>
      </span>
      {children}
    </li>
  );
}

const AdjustmentsIn = ({
  entitlement: { adjustments = [] },
  unit,
}: {
  entitlement: Entitlement;
  unit: LeaveYearUnit;
}) => (
  <span className="block text-xs text-muted-foreground">
    {adjustments.length === 0
      ? "No Adjustments"
      : adjustments.map((adjustment) => (
          <span key={adjustment.id} className="block">
            {signedText(adjustment.days, unit)} “{adjustment.reason}”,{" "}
            {adjustment.madeBy.name}
          </span>
        ))}
  </span>
);

const selectClass =
  "h-9 w-full rounded-md border bg-transparent px-3 text-sm aria-invalid:border-destructive";

export function YearlyAdditionForm({
  cell: { worker, entitlement, current, next },
  giving: { country, leaveYears },
  today,
  close,
}: {
  cell: {
    worker: { id: string; name: string };
    entitlement: TypeEntitlement;
    current: LeaveYearBounds;
    next: LeaveYearBounds;
  };
  giving: YearlyGiving;
  today: string;
  close: () => void;
}) {
  const { fetcher, saving, errors } = useDialogForm(close);
  const { unit, type, closed } = entitlement;
  // This one, unless its Carry-over is fixed.
  const years = yearsFrom(
    leaveYears,
    closed.current ? next : leaveYearHolding(leaveYears, today).bounds,
  );
  const fields = useYearlyFields(unit, {
    firstYear: years[0]!.start,
    // Never filled in: it mustn't run on, or stop, by accident.
    lastYear: "",
    reason: "",
  });
  const about = { workerId: worker.id, typeId: type.id, country, unit };
  const after = useYearlyPreview(
    "preview-yearly-addition",
    fields.asked && { ...about, ...fields.asked },
  )?.now;

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Yearly addition"
      className="flex flex-col gap-4"
    >
      <p className="text-sm">
        It counts only while they’re in {inText(countryName(country))}, and
        again if they move away and back.
      </p>
      <HiddenFields fields={{ intent: "add-yearly-addition", ...about }} />
      <YearlyFields
        workerName={worker.name}
        unit={unit}
        firstYears={years}
        lastYears={years}
        fields={fields}
        errors={errors}
      />
      <div className={figuresClass}>
        <p className="text-xs text-muted-foreground">
          {type.name}{" "}
          {entitlement.current.forNextYear || entitlement.next.forNextYear
            ? earnedForNext
            : "Entitlement"}{" "}
          with it, and the Adjustments already in it: is any for the same thing?
        </p>
        <ul
          aria-label="Adjustments and Entitlement"
          aria-live="polite"
          className="divide-y"
        >
          <YearSoFar
            label={`This Leave year, ${leaveYearDatesText(current)}`}
            days={yearlyJoins(entitlement.current)}
            unit={unit}
            after={after?.current}
          >
            <AdjustmentsIn entitlement={entitlement.current} unit={unit} />
          </YearSoFar>
          <YearSoFar
            label={`Next Leave year, ${leaveYearDatesText(next)}`}
            days={yearlyJoins(entitlement.next)}
            unit={unit}
            after={after?.next}
          >
            <AdjustmentsIn entitlement={entitlement.next} unit={unit} />
          </YearSoFar>
        </ul>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Give" onCancel={close} />
    </fetcher.Form>
  );
}

const figuresClass =
  "flex flex-col gap-1 rounded-md border px-3 py-1.5 text-sm";

/** What a Yearly addition joins where it can be taken only from the next Leave year (ADR 0125). */
const earnedForNext = "earned for the next Leave year";

/** The Entitlement before and after a change, once the server has said. */
function ChangeSoFar({
  addition: { typeName, leaveYears },
  today,
  preview,
}: {
  addition: ListedYearlyAddition;
  today: string;
  preview: ReturnType<typeof useYearlyPreview>;
}) {
  const { bounds: current } = leaveYearHolding(leaveYears, today);
  const { bounds: next } = leaveYearAfter(leaveYears, current);
  return (
    <div className={figuresClass}>
      <p className="text-xs text-muted-foreground">
        {typeName} {preview?.was?.forNextYear ? earnedForNext : "Entitlement"}{" "}
        with the change. Leave years that have ended stay as they were.
      </p>
      <div aria-live="polite">
        {preview?.was ? (
          <ul aria-label="Entitlement" className="divide-y">
            <YearSoFar
              label={`This Leave year, ${leaveYearDatesText(current)}`}
              days={preview.was.current}
              unit={preview.unit}
              after={preview.now.current}
            />
            <YearSoFar
              label={`Next Leave year, ${leaveYearDatesText(next)}`}
              days={preview.was.next}
              unit={preview.unit}
              after={preview.now.next}
            />
          </ul>
        ) : (
          <p>
            {preview
              ? "Nothing now: their Policy doesn’t count this Type per Leave year."
              : "–"}
          </p>
        )}
      </div>
    </div>
  );
}

/** `years` with `kept`, one's own now, first where it has ended or isn't among them. */
const withKept = (
  years: readonly LeaveYearBounds[],
  kept: LeaveYearBounds | null,
) =>
  !kept || years.some(({ start }) => start === kept.start)
    ? years
    : [kept, ...years];

/** The dialog that changes, ends or stops `addition`, as it was when opened. */
export function YearlyAdditionChangeDialog({
  addition,
  today,
  onClose,
}: {
  addition: ListedYearlyAddition;
  today: string;
  onClose: () => void;
}) {
  const [stopping, setStopping] = useState(false);
  const { workerName, typeName, notCounting } = addition;
  const over = notCounting?.why === "stopped" || notCounting?.why === "ended";
  const title = `${workerName}’s Yearly addition to ${typeName}`;
  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };
  if (stopping) {
    return (
      <FormDialog
        open
        onOpenChange={onOpenChange}
        title={`Stop ${title}`}
        description="For one made by mistake: it stops counting in this Leave year and every later one. To let this one count, choose it as the last Leave year instead."
      >
        <StopForm addition={addition} today={today} close={onClose} />
      </FormDialog>
    );
  }
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={`Change ${title}`}
      description="A change reaches this Leave year and every later one, and none that has ended."
    >
      <ChangeForm addition={addition} today={today} close={onClose} />
      {!over && (
        <div className="flex flex-col items-start gap-1.5 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setStopping(true)}
          >
            Stop it counting
          </Button>
          <p className="text-xs text-muted-foreground">
            For one made by mistake, so that it doesn’t count this Leave year
            either.
          </p>
        </div>
      )}
    </FormDialog>
  );
}

interface ChangingProps {
  addition: ListedYearlyAddition;
  today: string;
  close: () => void;
}

/** What says which one a form changes, and what of it the form read. */
const readOf = ({ id, version, unit }: ListedYearlyAddition) => ({
  id,
  version: String(version),
  unit,
});

function ChangeForm({ addition, today, close }: ChangingProps) {
  const { fetcher, saving, errors } = useDialogForm(close);
  const { unit, amount, first, last, reason, leaveYears } = addition;
  const stopped = addition.notCounting?.why === "stopped";
  const years = yearsFrom(
    leaveYears,
    leaveYearHolding(leaveYears, today).bounds,
  );
  const fields = useYearlyFields(unit, {
    amount,
    firstYear: first.start,
    lastYear: last ? last.start : noEnd,
    reason,
  });
  const about = readOf(addition);
  const preview = useYearlyPreview(
    "preview-yearly-addition-change",
    fields.asked && { ...about, ...fields.asked },
  );
  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="Yearly addition"
      className="flex flex-col gap-4"
    >
      {stopped && (
        <AmberNote>It was stopped: saving it makes it count again.</AmberNote>
      )}
      <HiddenFields fields={{ intent: "change-yearly-addition", ...about }} />
      <YearlyFields
        workerName={addition.workerName}
        unit={unit}
        firstYears={withKept(years, first)}
        lastYears={withKept(years, last)}
        fields={fields}
        errors={errors}
      />
      <ChangeSoFar addition={addition} today={today} preview={preview} />
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}

function StopForm({ addition, today, close }: ChangingProps) {
  const { fetcher, saving, errors } = useDialogForm(close);
  const about = readOf(addition);
  const preview = useYearlyPreview("preview-stopping-yearly-addition", about);
  return (
    <fetcher.Form
      method="post"
      aria-label="Stop the Yearly addition"
      className="flex flex-col gap-4"
    >
      <HiddenFields fields={{ intent: "stop-yearly-addition", ...about }} />
      <ChangeSoFar addition={addition} today={today} preview={preview} />
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Stop it" onCancel={close} />
    </fetcher.Form>
  );
}
