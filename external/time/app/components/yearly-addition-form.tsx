import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { type Country, countryName } from "@poc/ui/lib/countries";
import { useEffect, useId, useState } from "react";
import { useFetcher } from "react-router";

import type { Entitlement } from "../lib/balances";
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
import { noEnd, yearlyAmountTyped } from "../lib/yearly-additions";
import { HoursAndMinutes } from "./hours-and-minutes";
import {
  Buttons,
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
 * What the Yearly addition `fields` say would bring the Entitlement to, by the
 * action, which writes nothing: only the server knows all that cuts it with
 * the Allowance. Nothing is asked until `ready`.
 */
function useYearlyPreview(
  ready: { amount: number; firstYear: string; lastYear: string } | undefined,
  fields: Record<string, string>,
) {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked = ready && JSON.stringify(fields);
  useEffect(() => {
    if (asked === undefined) return;
    const waiting = setTimeout(
      () =>
        void submit(
          {
            ...(JSON.parse(asked) as Record<string, string>),
            intent: "preview-yearly-addition",
          },
          { method: "post" },
        ),
      settled,
    );
    return () => clearTimeout(waiting);
  }, [asked, submit]);
  // Only what was asked last, not what's still to be asked.
  const found = data && "ok" in data ? data.yearly : undefined;
  return state === "idle" &&
    ready &&
    found?.amount === ready.amount &&
    found.firstYear === ready.firstYear &&
    found.lastYear === ready.lastYear
    ? found
    : undefined;
}

/** A Leave year's Entitlement, what it would come to, and the Type's Adjustments in it. */
function YearSoFar({
  label,
  entitlement: { days, adjustments = [] },
  unit,
  after,
}: {
  label: string;
  entitlement: Entitlement;
  unit: LeaveYearUnit;
  after: number | undefined;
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
    </li>
  );
}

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
  const id = useId();
  const { fetcher, saving, errors } = useDialogForm(close);
  const { unit, type, closed } = entitlement;
  const [days, setDays] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [reason, setReason] = useState("");
  // This one, unless its Carry-over is fixed.
  const years = yearsFrom(
    leaveYears,
    closed.current ? next : leaveYearHolding(leaveYears, today).bounds,
  );
  const [firstYear, setFirstYear] = useState(years[0]!.start);
  // Never filled in: it mustn't run on, or stop, by accident.
  const [lastYear, setLastYear] = useState("");
  const amount = yearlyAmountTyped(unit, { days, hours, minutes });
  const about = { workerId: worker.id, typeId: type.id, country, unit };
  const preview = useYearlyPreview(
    amount === undefined || lastYear === ""
      ? undefined
      : { amount, firstYear, lastYear },
    { ...about, days, hours, minutes, firstYear, lastYear },
  );
  const everyDay = countsEveryDay(unit);
  const yearOptions = years.map((bounds) => (
    <option key={bounds.start} value={bounds.start}>
      {leaveYearDatesText(bounds)}
    </option>
  ));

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
      {heldInMinutes(unit) ? (
        <HoursAndMinutes
          legend="Amount a Leave year"
          hours={[hours, setHours]}
          minutes={[minutes, setMinutes]}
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
              value={days}
              onChange={(event) => setDays(event.target.value)}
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
            value={firstYear}
            onChange={(event) => setFirstYear(event.target.value)}
          >
            {yearOptions}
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
            value={lastYear}
            onChange={(event) => setLastYear(event.target.value)}
          >
            <option value="">Choose one, or no end</option>
            <option value={noEnd}>No end</option>
            {yearOptions}
          </select>
        )}
      </FormField>
      <FormField
        name="reason"
        id={`${id}-reason`}
        label="Reason"
        hint={`${worker.name} reads it. Don’t name a child or a health condition: “Extra days by law” is enough`}
        error={errors.reason}
      >
        {(control) => (
          <Textarea
            {...control}
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </FormField>
      <div className="flex flex-col gap-1 rounded-md border px-3 py-1.5 text-sm">
        <p className="text-xs text-muted-foreground">
          {type.name} Entitlement with it, and the Adjustments already in it: is
          any for the same thing?
        </p>
        <ul
          aria-label="Adjustments and Entitlement"
          aria-live="polite"
          className="divide-y"
        >
          <YearSoFar
            label={`This Leave year, ${leaveYearDatesText(current)}`}
            entitlement={entitlement.current}
            unit={unit}
            after={preview?.current}
          />
          <YearSoFar
            label={`Next Leave year, ${leaveYearDatesText(next)}`}
            entitlement={entitlement.next}
            unit={unit}
            after={preview?.next}
          />
        </ul>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Give" onCancel={close} />
    </fetcher.Form>
  );
}
