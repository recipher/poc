import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useId, useState } from "react";

import type { ResolvedTimesheet } from "../../lib/effective-policy";
import {
  timesheetText,
  type Timesheet,
  type TimesheetState,
} from "../../lib/policies";
import {
  tickClass,
  useDialogForm,
  type FormCheck,
} from "../../lib/dialog-form";
import { FieldError, Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";
import { usePageForm } from "./page-form";
import { atStart, inText } from "../../lib/place-names";

/**
 * Sets what `policy` makes its Workers' Timesheet (ADR 0075): Off,
 * Optional, or Required from a date, which starts from what it is, else
 * what the layer above says, else `today`, and may be in the future. Below
 * the Default it can be left to the layer above; the Default's is never
 * blank. An Account Policy may raise its Country's, never lower it, which
 * the data refuses.
 */
export function TimesheetDialog({
  policy,
  above,
  today,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  /** What the layers above make it, and which Policy says so, if any. */
  above: ResolvedTimesheet<NamedPolicy> | undefined;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<Timesheet>;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "Required: each Working day from the date needs a record. Optional: Workers may record. Off: they can’t.";
  const handBack =
    check || policy.timesheet === null || policy.country === null
      ? undefined
      : `Use ${above?.from?.name ?? "Default"}`;
  const fromAbove =
    above?.timesheet.state === "required" ? above.timesheet.from : undefined;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Timesheet in ${titleName(policy)}`}
      description={
        above
          ? `${above.from ? atStart(inText(above.from.name)) : "No Policy above"} makes it ${timesheetText(above.timesheet)}.${
              policy.accountId === null
                ? ""
                : " An Account Policy may raise it, never lower it."
            } ${meaning}`
          : meaning
      }
    >
      {open && (
        <TimesheetForm
          state={policy.timesheet?.state ?? above?.timesheet.state ?? "off"}
          from={
            policy.timesheet?.state === "required"
              ? policy.timesheet.from
              : (fromAbove ?? today)
          }
          handBack={handBack}
          close={close}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `TimesheetDialog`, or, with `check`, checking its fields. */
function TimesheetForm({
  state: initialState,
  from: initialFrom,
  handBack,
  close,
  check,
}: {
  state: TimesheetState;
  from: string;
  /** What the button that leaves it to the layer above says, if it shows. */
  handBack: string | undefined;
  close: () => void;
  check?: FormCheck<Timesheet>;
}) {
  const id = useId();
  const { fetcher, saving, invalid, errors, values } = useDialogForm(
    close,
    check,
  );
  const { form } = usePageForm({ saving, invalid });
  const [state, setState] = useState<TimesheetState>(
    (values?.timesheet as TimesheetState | undefined) ?? initialState,
  );
  const [from, setFrom] = useState(values?.timesheetFrom ?? initialFrom);
  const options = [
    { value: "off", label: "Off", hint: "Workers can’t record" },
    { value: "optional", label: "Optional", hint: "Workers may record" },
    {
      value: "required",
      label: "Required",
      hint: "Each Working day from a date needs a record",
    },
  ] as const;
  return (
    <fetcher.Form
      ref={form}
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      action={check?.action}
      aria-label="Timesheet"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-timesheet" : "set-timesheet"}
      />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Timesheet is</legend>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="radio"
              name="timesheet"
              value={option.value}
              className={tickClass}
              checked={state === option.value}
              onChange={() => setState(option.value)}
            />
            {option.label}
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </label>
        ))}
        {errors.timesheet && <FieldError>{errors.timesheet}</FieldError>}
      </fieldset>
      {state === "required" && (
        <FormField
          name="timesheetFrom"
          id={`${id}-from`}
          label="Applies from"
          hint="Days before it are never missing. It may be in the future."
          error={errors.timesheetFrom}
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              name="timesheetFrom"
              className="w-44"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          )}
        </FormField>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-timesheet" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}
