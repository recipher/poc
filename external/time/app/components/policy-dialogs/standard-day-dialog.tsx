import { Input } from "@poc/ui/components/input";
import { useId } from "react";

import { standardDayEffect } from "../../lib/policies";
import { useDialogForm } from "../../lib/dialog-form";
import { durationText } from "../../lib/timesheet";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";

/**
 * Sets how long `policy` makes each Working day of a Worker with no
 * Working pattern, in hours and minutes. Below the Default, both left
 * blank leave it to the layer above, which it says; the Default always
 * has one. It says what saving Recounts.
 */
export function StandardDayDialog({
  policy,
  above,
  typesInHours,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /** What the layers above make it, and which Policy says so. */
  above: { minutes: number; from: NamedPolicy | undefined } | undefined;
  /** The names of the Types the Policy's stack counts in hours. */
  typesInHours: readonly string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "How long each Working day is for a Worker with no Working pattern.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Standard day in ${titleName(policy)}`}
      description={
        above
          ? `${meaning} ${above.from?.name ?? "Default"} gives ${durationText(above.minutes)}.`
          : meaning
      }
    >
      {open && (
        <StandardDayForm
          minutes={policy.standardDay ?? undefined}
          hint={
            above
              ? "Leave both blank to take the layer above’s"
              : "More than 0, at most 24h"
          }
          effect={standardDayEffect(typesInHours)}
          close={close}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `StandardDayDialog`. */
function StandardDayForm({
  minutes,
  hint,
  effect,
  close,
}: {
  /** The Policy's own Standard day, if it sets one. */
  minutes: number | undefined;
  hint: string;
  effect: string;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const field = (name: "hours" | "minutes", label: string, value: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={`${id}-${name}`}
        name={name}
        type="number"
        min={0}
        max={name === "hours" ? 24 : 59}
        className="w-20"
        aria-invalid={errors.standardDay ? true : undefined}
        aria-describedby={`${id}-hint`}
        defaultValue={values?.[name] ?? value}
      />
    </div>
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by the fields.
      noValidate
      aria-label="Standard day"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-standard-day" />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Standard day</legend>
        <div className="flex items-start gap-3">
          {field(
            "hours",
            "Hours",
            minutes === undefined ? "" : String(Math.floor(minutes / 60)),
          )}
          {field(
            "minutes",
            "Minutes",
            minutes === undefined ? "" : String(minutes % 60),
          )}
        </div>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
        {errors.standardDay && (
          <p className="text-xs font-medium text-destructive">
            {errors.standardDay}
          </p>
        )}
      </fieldset>
      <p className="text-xs text-muted-foreground">{effect}</p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
