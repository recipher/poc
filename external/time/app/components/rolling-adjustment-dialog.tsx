import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";

import { isIsoDate } from "../lib/days";
import { useDialogForm } from "../lib/dialog-form";
import {
  type RollingAdjustment,
  rollingAdjustmentText,
} from "../lib/rolling-adjustments";
import {
  countsForText,
  overNowText,
  overWithText,
  type RollingEntitlement,
  rollingLeaveWith,
} from "../lib/rolling-entitlement";
import type { RollingLeave } from "../lib/rolling-periods";
import { rollingSpanText } from "../lib/rolling-setting";
import { heldInMinutes, partsOfOne } from "../lib/unit-facts";
import {
  countedText,
  fromToAmounts,
  hoursAndMinutesOf,
  signedCountedText,
  splitBy,
  weeksAndDaysOf,
} from "../lib/units";
import { Entry } from "./adjustment-dialog";
import { AdjustmentEntry } from "./adjustment-entry";
import { WeeksAndDays } from "./arrival-adjustment-dialog";
import { HoursAndMinutes } from "./hours-and-minutes";
import { Buttons, FormDialog, FormError } from "./policy-dialogs/dialog-parts";

/** One Type of a Worker's counted per Rolling period, as one is made to it. */
export interface AdjustedRolling {
  worker: {
    id: string;
    name: string;
    startDate: string;
    leavingDate: string | null;
  };
  rolling: RollingEntitlement;
}

/**
 * Makes an Adjustment to a Rolling period (ADR 0103): an amount in the
 * Type's unit, on a date, today unless changed, and a required reason,
 * saying which days it will count for, what's left today and which days
 * are over, with "Counter this" beside each made before.
 */
export function RollingAdjustmentDialog({
  adjusted,
  today,
  onClose,
}: {
  adjusted: AdjustedRolling | undefined;
  today: string;
  onClose: () => void;
}) {
  return (
    <FormDialog
      open={adjusted !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        adjusted
          ? `Adjust ${adjusted.worker.name}’s ${adjusted.rolling.typeName}`
          : "Adjust"
      }
      description="An Adjustment is never changed or removed: counter it with another."
    >
      {adjusted && (
        <RollingAdjustmentForm
          adjusted={adjusted}
          today={today}
          close={onClose}
        />
      )}
    </FormDialog>
  );
}

/**
 * How what the Type gives today is made up: the Allowance, each Adjustment
 * that counts today and the total; then those that don't. `counter` fills
 * in the opposite of any of them.
 */
function MadeUp({
  rolling: { rolling, adjustments },
  leave,
  today,
  counter,
}: {
  rolling: RollingEntitlement;
  leave: RollingLeave;
  today: string;
  counter: (adjustment: RollingAdjustment) => void;
}) {
  const { unit } = leave;
  const { allowance, entitlement } = leave.givenOn(today);
  const now = adjustments.filter(({ date }) =>
    leave.adjustmentCounts(date, today),
  );
  const others = adjustments.filter((one) => !now.includes(one));
  const given = rolling.setting.allowance;
  const entry = (adjustment: RollingAdjustment) => (
    <AdjustmentEntry
      key={adjustment.id}
      adjustment={adjustment}
      unit={unit}
      text={rollingAdjustmentText(adjustment)}
      onCounter={() => counter(adjustment)}
    />
  );
  return (
    <div className="rounded-md border px-3 py-1 text-sm">
      <ul aria-label="How it’s made up" className="divide-y">
        <Entry label="Allowance" days={countedText(allowance, unit)}>
          {allowance !== given
            ? `${countedText(given, unit)}, pro-rated by Working pattern.`
            : undefined}
        </Entry>
        {now.map(entry)}
        <Entry
          label={`Today, ${rollingSpanText(rolling.setting)}`}
          days={signedCountedText(entitlement, unit)}
          strong
        />
      </ul>
      {others.length > 0 && (
        <>
          <p className="border-t pt-2 text-xs font-medium">
            Not counting today
          </p>
          <ul aria-label="Not counting today" className="divide-y">
            {others.map(entry)}
          </ul>
        </>
      )}
    </div>
  );
}

function RollingAdjustmentForm({
  adjusted: { worker, rolling },
  today,
  close,
}: {
  adjusted: AdjustedRolling;
  today: string;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const days = useState(values?.amountDays ?? "");
  const hours = useState(values?.amountHours ?? "");
  const minutes = useState(values?.amountMinutes ?? "");
  const [date, setDate] = useState(values?.date ?? today);
  const [reason, setReason] = useState(values?.reason ?? "");
  const { setting } = rolling.rolling;
  const leave = rollingLeaveWith(rolling, today);
  const { unit } = leave;
  const whole = partsOfOne(unit) === 1;
  const amount = heldInMinutes(unit)
    ? hoursAndMinutesOf(hours[0], minutes[0])
    : weeksAndDaysOf("", days[0], whole);
  const dated = isIsoDate(date);
  const adjusted =
    dated && amount
      ? rollingLeaveWith(rolling, today, { date, amount })
      : undefined;
  const { left } = leave.balanceOn(today);
  const overNow = overNowText(leave, setting);
  const overWith = adjusted && overWithText(leave, adjusted);
  const counter = (adjustment: RollingAdjustment) => {
    const opposite = -adjustment.amount;
    setDate(adjustment.date);
    if (heldInMinutes(unit)) {
      const [h, m] = splitBy(opposite, 60);
      hours[1](h);
      minutes[1](m);
    } else {
      days[1](String(opposite));
    }
  };

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Adjustment"
      className="flex flex-col gap-4"
    >
      <MadeUp rolling={rolling} leave={leave} today={today} counter={counter} />
      <input type="hidden" name="intent" value="add-rolling-adjustment" />
      <input type="hidden" name="workerId" value={worker.id} />
      <input type="hidden" name="typeId" value={rolling.typeId} />
      <input type="hidden" name="unit" value={unit} />
      {heldInMinutes(unit) ? (
        <HoursAndMinutes
          legend="Amount"
          name="amount"
          hours={hours}
          minutes={minutes}
          hint="Added, or negative to take away"
          error={errors.amount}
        />
      ) : (
        <WeeksAndDays
          legend="Amount"
          name="amount"
          days={days}
          step={whole ? 1 : 0.5}
          hint={`In ${whole ? "whole calendar" : "half"} days, or negative to take away`}
          error={errors.amount}
        />
      )}
      <FormField
        name="date"
        id={`${id}-date`}
        label="Date"
        hint={
          dated ? countsForText(leave, setting, date) : "The day it counts by"
        }
        error={errors.date}
      >
        {(control) => (
          <Input
            {...control}
            name="date"
            type="date"
            className="w-44"
            min={worker.startDate}
            max={worker.leavingDate ?? undefined}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        )}
      </FormField>
      <FormField
        name="reason"
        id={`${id}-reason`}
        label="Reason"
        hint={`${worker.name} reads it`}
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
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>
          Left today:{" "}
          {adjusted
            ? fromToAmounts(left, adjusted.balanceOn(today).left, unit)
            : signedCountedText(left, unit)}
        </p>
        {overNow && <p>{overNow}</p>}
        {overWith && <p>{overWith}</p>}
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Adjust" onCancel={close} />
    </fetcher.Form>
  );
}
