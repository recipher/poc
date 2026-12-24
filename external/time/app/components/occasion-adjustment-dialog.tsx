import { Button } from "@poc/ui/components/button";
import { DialogFooter } from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";

import { shortDayText } from "../lib/days";
import { useDialogForm } from "../lib/dialog-form";
import type { OccasionEntitlement } from "../lib/occasion-figures";
import {
  type OccasionAdjustment,
  occasionAdjustmentText,
  whatForText,
} from "../lib/occasions";
import {
  countedText,
  hoursAndMinutesOf,
  signedCountedText,
  weeksAndDaysOf,
} from "../lib/units";
import { Entry } from "./adjustment-dialog";
import { WeeksAndDays } from "./arrival-adjustment-dialog";
import { HoursAndMinutes } from "./hours-and-minutes";
import { Buttons, FormDialog, FormError } from "./policy-dialogs/dialog-parts";
import { RecordBadge } from "./record-badge";

/** One of a Worker's Occasions, as an Adjustment is made to it. */
export interface AdjustedOccasion {
  worker: { id: string; name: string };
  occasion: OccasionEntitlement & { typeName: string };
}

/**
 * Makes an Adjustment to one Occasion (ADR 0103): an amount in the unit it
 * fixed and a required reason, saying what it comes to, with "Counter this"
 * beside each made before. One with no fixed amount says it takes none.
 */
export function OccasionAdjustmentDialog({
  adjusted,
  onClose,
}: {
  adjusted: AdjustedOccasion | undefined;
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
          ? `Adjust ${adjusted.worker.name}’s ${adjusted.occasion.typeName}, ${whatForText(adjusted.occasion)}`
          : "Adjust"
      }
      description="An Adjustment is never changed or removed: counter it with another."
    >
      {adjusted && (
        <OccasionAdjustmentForm adjusted={adjusted} close={onClose} />
      )}
    </FormDialog>
  );
}

/**
 * How what the Occasion gives is made up: what its setting gives, pro-rated
 * where it is, each Adjustment, which `counter`, where one may be made,
 * fills in the opposite of, and the total.
 */
function MadeUp({
  occasion,
  counter,
}: {
  occasion: OccasionEntitlement;
  counter: ((adjustment: OccasionAdjustment) => void) | undefined;
}) {
  const { unit, given, allowance, entitlement } = occasion;
  const amount = (count: number | null) =>
    count === null ? "No fixed amount" : signedCountedText(count, unit);
  return (
    <div className="rounded-md border px-3 py-1 text-sm">
      <ul aria-label="How it’s made up" className="divide-y">
        <Entry label="Allowance" days={amount(allowance)}>
          {given !== null && given !== allowance
            ? `${countedText(given, unit)}, pro-rated by Working pattern.`
            : undefined}
        </Entry>
        {occasion.adjustments.map((adjustment) => (
          <Entry
            key={adjustment.id}
            label={
              <>
                <RecordBadge kind="adjustment" />
                <span className="text-xs text-muted-foreground">
                  {adjustment.madeBy.name},{" "}
                  {shortDayText(adjustment.madeAt.slice(0, 10))}
                </span>
              </>
            }
            days={`${adjustment.amount < 0 ? "−" : "+"}${countedText(adjustment.amount, unit)}`}
          >
            {occasionAdjustmentText(adjustment, unit)}
            {counter && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="ml-2 h-auto p-0 text-xs"
                aria-label={`Counter this: ${occasionAdjustmentText(adjustment, unit)}`}
                onClick={() => counter(adjustment)}
              >
                Counter this
              </Button>
            )}
          </Entry>
        ))}
        <Entry label="Given for this" days={amount(entitlement)} strong />
      </ul>
    </div>
  );
}

/** `count` as a whole number of `size` and the rest, signed alike, as typed. */
const splitBy = (count: number, size: number): [string, string] => {
  const whole = Math.trunc(count / size);
  return [String(whole), String(count - whole * size)];
};

function OccasionAdjustmentForm({
  adjusted,
  close,
}: {
  adjusted: AdjustedOccasion;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const { worker, occasion } = adjusted;
  const { unit, entitlement } = occasion;
  const inWeeks = unit === "weeks";
  const weeks = useState(values?.amountWeeks ?? "");
  const days = useState(values?.amountDays ?? "");
  const hours = useState(values?.amountHours ?? "");
  const minutes = useState(values?.amountMinutes ?? "");
  const [reason, setReason] = useState(values?.reason ?? "");

  if (entitlement === null) {
    return (
      <div className="flex flex-col gap-4">
        <MadeUp occasion={occasion} counter={undefined} />
        <p className="text-sm text-muted-foreground">
          There’s no fixed amount for this, so it takes no Adjustments.
        </p>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={close}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const amount =
    unit === "hours"
      ? hoursAndMinutesOf(hours[0], minutes[0])
      : weeksAndDaysOf(inWeeks ? weeks[0] : "", days[0], unit !== "days");
  const counter = (adjustment: OccasionAdjustment) => {
    const opposite = -adjustment.amount;
    if (unit === "hours") {
      const [h, m] = splitBy(opposite, 60);
      hours[1](h);
      minutes[1](m);
    } else if (inWeeks) {
      const [w, d] = splitBy(opposite, 7);
      weeks[1](w);
      days[1](d);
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
      <MadeUp occasion={occasion} counter={counter} />
      <input type="hidden" name="intent" value="add-occasion-adjustment" />
      <input type="hidden" name="workerId" value={worker.id} />
      <input type="hidden" name="occasionId" value={occasion.occasionId} />
      <input type="hidden" name="unit" value={unit} />
      {unit === "hours" ? (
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
          {...(inWeeks ? { weeks } : {})}
          days={days}
          step={unit === "days" ? 0.5 : 1}
          hint={
            unit === "days"
              ? "In half days, or negative to take away"
              : unit === "calendarDays"
                ? "In whole calendar days, or negative to take away"
                : "Added, or negative to take away"
          }
          error={errors.amount}
        />
      )}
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
      <p className="text-sm text-muted-foreground">
        {occasion.typeName}, {whatForText(occasion)}:{" "}
        {signedCountedText(entitlement, unit)}
        {amount !== undefined && amount !== 0 && (
          <>
            {" "}
            →{" "}
            <strong className="text-foreground">
              {signedCountedText(entitlement + amount, unit)}
            </strong>
          </>
        )}
      </p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Adjust" onCancel={close} />
    </fetcher.Form>
  );
}
