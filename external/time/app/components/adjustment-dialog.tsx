import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { useId, useState } from "react";

import { shortDayText } from "../lib/days";
import type { TypeEntitlement } from "../lib/entitlements";
import type { LeaveYearBounds } from "../lib/leave-year";
import { daysText } from "../lib/policies";
import { tickClass, useDialogForm } from "../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./policy-dialogs";

/** The cell an Adjustment is made from: a Worker's Entitlement of one Type. */
export interface AdjustedCell {
  worker: { id: string; name: string };
  entitlement: TypeEntitlement;
  current: LeaveYearBounds;
  next: LeaveYearBounds;
}

/** A Leave year's dates, as the dialog says them. */
const yearText = ({ start, end }: LeaveYearBounds) =>
  `${shortDayText(start)} – ${shortDayText(end)}`;

/**
 * Makes an Adjustment to `cell`'s Entitlement: signed days in halves,
 * never 0, this Leave year or the next, and a required reason, saying what
 * the Entitlement comes to with it.
 */
export function AdjustmentDialog({
  cell,
  onClose,
}: {
  cell: AdjustedCell | undefined;
  onClose: () => void;
}) {
  return (
    <FormDialog
      open={cell !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        cell
          ? `Adjust ${cell.worker.name}’s ${cell.entitlement.type.name}`
          : "Adjust"
      }
      description="An Adjustment is never changed or removed: counter it with another."
    >
      {cell && <AdjustmentForm cell={cell} close={onClose} />}
    </FormDialog>
  );
}

function AdjustmentForm({
  cell,
  close,
}: {
  cell: AdjustedCell;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [days, setDays] = useState(values?.days ?? "");
  const [leaveYear, setLeaveYear] = useState<"this" | "next">(
    values?.leaveYear === "next" ? "next" : "this",
  );
  const { worker, entitlement } = cell;
  const now = (leaveYear === "next" ? entitlement.next : entitlement.current)
    .days;
  const typed = Number(days);
  const valid =
    days.trim() !== "" &&
    Number.isFinite(typed) &&
    typed !== 0 &&
    Number.isInteger(typed * 2);

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Adjustment"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="add-adjustment" />
      <input type="hidden" name="workerId" value={worker.id} />
      <input type="hidden" name="typeId" value={entitlement.type.id} />
      <FormField
        name="days"
        id={`${id}-days`}
        label="Days"
        hint="In halves: 2 to add, or -1.5 to take away"
        error={errors.days}
      >
        {(control) => (
          <Input
            {...control}
            name="days"
            type="number"
            step={0.5}
            className="w-32"
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        )}
      </FormField>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Leave year</legend>
        {(["this", "next"] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="leaveYear"
              value={option}
              className={tickClass}
              checked={leaveYear === option}
              onChange={() => setLeaveYear(option)}
            />
            {option === "this"
              ? `This Leave year, ${yearText(cell.current)}`
              : `Next Leave year, ${yearText(cell.next)}`}
          </label>
        ))}
      </fieldset>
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
            defaultValue={values?.reason ?? ""}
          />
        )}
      </FormField>
      <p className="text-sm text-muted-foreground">
        {entitlement.type.name} Entitlement: {daysText(now)}
        {valid && (
          <>
            {" "}
            →{" "}
            <strong className="text-foreground">{daysText(now + typed)}</strong>
          </>
        )}
      </p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Adjust" onCancel={close} />
    </fetcher.Form>
  );
}
