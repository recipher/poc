import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";

import type { ResolvedTimesheet } from "../../lib/effective-policy";
import {
  timesheetFields,
  timesheetText,
  type Timesheet,
  type TimesheetState,
} from "../../lib/policies";
import { useDialogForm, type FormCheck } from "../../lib/dialog-form";
import { checkTimesheet } from "../../lib/policy-checks";
import { Buttons, FormError } from "../form-parts";
import { FormDialog } from "../form-dialog";
import { titleName, type NamedPolicy } from "./dialog-values";
import { usePageForm } from "./page-form";
import { atStart, inText } from "../../lib/place-names";

export function TimesheetDialog({
  policy,
  above,
  today,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  above: ResolvedTimesheet<NamedPolicy> | undefined;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
  const { fetcher, saving, invalid, server, errors, values } = useDialogForm(
    close,
    check,
  );
  const checks = useInlineChecks({
    fields: timesheetFields,
    idPrefix: "timesheet",
    check: checkTimesheet,
    server,
  });
  const { form } = usePageForm({ saving, invalid, toFix: checks.toFix });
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
      {...checks.form}
      action={check?.action}
      aria-label="Timesheet"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-timesheet" : "set-timesheet"}
      />
      <FormField {...checks.field("timesheet")} group label="Timesheet is">
        {(control) => (
          <RadioGroup
            {...control}
            name="timesheet"
            required
            value={state}
            onValueChange={(next) => setState(next as TimesheetState)}
          >
            {options.map(({ value, label, hint }) => (
              <RadioGroupItem key={value} value={value} hint={hint}>
                {label}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        )}
      </FormField>
      {state === "required" && (
        <FormField
          {...checks.field("timesheetFrom")}
          label="Applies from"
          hint="Days before it are never Missing. It may be in the future."
        >
          {(control) => (
            <DatePicker
              {...control}
              name="timesheetFrom"
              required
              className="w-44"
              value={from}
              onValueChange={setFrom}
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
