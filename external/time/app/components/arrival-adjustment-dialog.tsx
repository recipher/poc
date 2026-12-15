import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import {
  type ArrivalEntitlement,
  arrivalAdjustmentText,
  countedText,
} from "../lib/arrivals";
import { addDays, shortDayText } from "../lib/days";
import { useDialogForm } from "../lib/dialog-form";
import { Entry } from "./adjustment-dialog";
import { Buttons, FormDialog, FormError } from "./policy-dialogs";
import { RecordBadge } from "./record-badge";

/** One Type of one Arrival of a Worker's, as an Adjustment is made to it. */
export interface AdjustedArrival {
  worker: { id: string; name: string };
  arrival: ArrivalEntitlement & { typeName: string };
}

/**
 * Makes an Adjustment to one Type of one Arrival (ADR 0083): an amount in
 * the unit it fixed (none with no limit but the Window), an extension of
 * its Window in weeks and days, or both, and a required reason, saying
 * what the Allowance and the last day to take it come to.
 */
export function ArrivalAdjustmentDialog({
  adjusted,
  onClose,
}: {
  adjusted: AdjustedArrival | undefined;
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
          ? `Adjust ${adjusted.worker.name}’s ${adjusted.arrival.typeName}, ${adjusted.arrival.arrival}`
          : "Adjust"
      }
      description="An Adjustment is never changed or removed: counter it with another."
    >
      {adjusted && (
        <ArrivalAdjustmentForm adjusted={adjusted} close={onClose} />
      )}
    </FormDialog>
  );
}

/** An amount counted for an Arrival, signed below nothing. */
const amountText = (days: number, unit: ArrivalEntitlement["unit"]) =>
  `${days < 0 ? "−" : ""}${countedText(days, unit)}`;

/**
 * How the Arrival's Type is made up: the Allowance its setting gives,
 * each Adjustment, the total and the Window's last day.
 */
function MadeUp({ arrival }: { arrival: ArrivalEntitlement }) {
  const { unit, given, allowance } = arrival;
  return (
    <div className="rounded-md border px-3 py-1 text-sm">
      <ul aria-label="How it’s made up" className="divide-y">
        <Entry
          label="Allowance"
          days={given === null ? "No limit" : countedText(given, unit)}
        >
          {`The Policy closes the Window on ${shortDayText(arrival.policyLast)}.`}
        </Entry>
        {arrival.adjustments.map((adjustment) => (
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
            days={
              adjustment.amount === null
                ? "–"
                : `${adjustment.amount < 0 ? "−" : "+"}${countedText(adjustment.amount, unit)}`
            }
          >
            {arrivalAdjustmentText(adjustment, unit)}
          </Entry>
        ))}
        <Entry
          label="For this arrival"
          days={allowance === null ? "No limit" : amountText(allowance, unit)}
          strong
        >
          {`To take by ${shortDayText(arrival.window.last)}.`}
        </Entry>
      </ul>
    </div>
  );
}

/** Two numbers typed, weeks and days, as days; nothing if either isn't one. */
function typedDays(weeks: string, days: string) {
  const w = weeks.trim() === "" ? 0 : Number(weeks);
  const d = days.trim() === "" ? 0 : Number(days);
  return Number.isFinite(w) && Number.isFinite(d) ? w * 7 + d : undefined;
}

/** Weeks and days, each a field of `name`, in a group with its error. */
function WeeksAndDays({
  legend,
  name,
  weeks,
  days,
  hint,
  error,
  step = 1,
}: {
  legend: string;
  name: string;
  weeks?: [string, (value: string) => void];
  days: [string, (value: string) => void];
  hint: string;
  error: string | undefined;
  step?: number;
}) {
  const id = useId();
  const help = `${id}-help`;
  const field = (
    label: string,
    suffix: "Weeks" | "Days",
    [value, setValue]: [string, (value: string) => void],
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-${suffix}`}>{label}</Label>
      <Input
        id={`${id}-${suffix}`}
        name={`${name}${suffix}`}
        type="number"
        step={suffix === "Days" ? step : 1}
        className="w-24"
        aria-describedby={help}
        {...(error ? { "aria-invalid": true } : {})}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </div>
  );
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend
        className={cn(
          "mb-1.5 text-sm font-medium",
          error && "text-destructive",
        )}
      >
        {legend}
      </legend>
      <div className="flex gap-3">
        {weeks && field("Weeks", "Weeks", weeks)}
        {field("Days", "Days", days)}
      </div>
      <p
        id={help}
        aria-live="polite"
        className={cn(
          "min-h-4 text-xs",
          error ? "font-medium text-destructive" : "text-muted-foreground",
        )}
      >
        {error ?? hint}
      </p>
    </fieldset>
  );
}

function ArrivalAdjustmentForm({
  adjusted,
  close,
}: {
  adjusted: AdjustedArrival;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const { worker, arrival } = adjusted;
  const { unit, allowance } = arrival;
  const inWeeks = unit === "weeks";
  const amountWeeks = useState(values?.amountWeeks ?? "");
  const amountDays = useState(values?.amountDays ?? "");
  const extensionWeeks = useState(values?.extensionWeeks ?? "");
  const extensionDays = useState(values?.extensionDays ?? "");
  const [reason, setReason] = useState(values?.reason ?? "");
  const amount = typedDays(inWeeks ? amountWeeks[0] : "", amountDays[0]);
  const extension = typedDays(extensionWeeks[0], extensionDays[0]);
  const lastDay =
    extension === undefined || extension === 0
      ? undefined
      : addDays(arrival.policyLast, arrival.extension + extension);
  const holidays =
    allowance !== null && arrival.holidays > 0
      ? `${arrival.holidays} ${arrival.holidays === 1 ? "Holiday falls" : "Holidays fall"} inside this leave`
      : undefined;

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Adjustment"
      className="flex flex-col gap-4"
    >
      <MadeUp arrival={arrival} />
      <input type="hidden" name="intent" value="add-arrival-adjustment" />
      <input type="hidden" name="workerId" value={worker.id} />
      <input type="hidden" name="arrivalId" value={arrival.arrivalId} />
      <input type="hidden" name="typeId" value={arrival.typeId} />
      <input type="hidden" name="unit" value={unit} />
      {holidays && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{holidays}.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              amountWeeks[1]("");
              amountDays[1](String(arrival.holidays));
              setReason(holidays);
            }}
          >
            Give them back
          </Button>
        </div>
      )}
      {allowance !== null && (
        <WeeksAndDays
          legend="Amount"
          name="amount"
          {...(inWeeks ? { weeks: amountWeeks } : {})}
          days={amountDays}
          step={inWeeks ? 1 : 0.5}
          hint={
            inWeeks
              ? "Added, or negative to take away"
              : "In halves, or negative to take away"
          }
          error={errors.amount}
        />
      )}
      <WeeksAndDays
        legend="Extend the Window"
        name="extension"
        weeks={extensionWeeks}
        days={extensionDays}
        hint="Added to its close, or negative to take back an extension"
        error={errors.extension}
      />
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
        {allowance !== null && (
          <p>
            {arrival.typeName} for this arrival: {amountText(allowance, unit)}
            {amount !== undefined && amount !== 0 && (
              <>
                {" "}
                →{" "}
                <strong className="text-foreground">
                  {amountText(allowance + amount, unit)}
                </strong>
              </>
            )}
          </p>
        )}
        <p>
          Last day to take it: {shortDayText(arrival.window.last)}
          {lastDay && (
            <>
              {" "}
              →{" "}
              <strong className="text-foreground">
                {shortDayText(lastDay)}
              </strong>
            </>
          )}
        </p>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Adjust" onCancel={close} />
    </fetcher.Form>
  );
}
