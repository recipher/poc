import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

import { monthNames, leaveYearText, type LeaveYear } from "../../lib/policies";
import { useDialogForm, type FormCheck } from "../../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";

/**
 * Sets when `policy`'s Leave year starts: a day and a month. Below the
 * Default, it says what the layer above gives, and one the Policy sets can
 * be left to the layer above again.
 */
export function LeaveYearDialog({
  policy,
  above,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  /** When the layers above start it, and which Policy says so. */
  above: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<LeaveYear>;
}) {
  const close = () => onOpenChange(false);
  const moving =
    "Leave years that have ended stay as they are. The time between the last of those and the new start gives a share of the Allowance, and anything left of it carries over.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Leave year in ${titleName(policy)}`}
      description={
        above
          ? `${above.from.name} starts it on ${leaveYearText(above.leaveYear)}. ${moving}`
          : moving
      }
    >
      {open && (
        <LeaveYearForm
          // The Default always has one; below it, the layer above's to start from.
          leaveYear={policy.leaveYear ?? above!.leaveYear}
          handBack={
            !check && policy.leaveYear && above
              ? `Use ${above.from.name}`
              : undefined
          }
          close={close}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `LeaveYearDialog`, or, with `check`, checking its fields. */
function LeaveYearForm({
  leaveYear,
  handBack,
  close,
  check,
}: {
  leaveYear: LeaveYear;
  /** What the button that leaves it to the layer above says, if it shows. */
  handBack: string | undefined;
  close: () => void;
  check?: FormCheck<LeaveYear>;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close, check);
  // It sets a day and month alone, 1 January where there's none to start from.
  const start =
    leaveYear.from === "startDate" ? { day: 1, month: 1 } : leaveYear;
  const [month, setMonth] = useState(String(values?.month ?? start.month));
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      action={check?.action}
      aria-label="Leave year"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-leave-year" : "set-leave-year"}
      />
      <div className="flex flex-wrap items-start gap-3">
        <FormField
          name="day"
          id={`${id}-day`}
          label="Day"
          hint="1 to 28"
          error={errors.day}
        >
          {(control) => (
            <Input
              {...control}
              name="day"
              type="number"
              min={1}
              max={28}
              className="w-20"
              defaultValue={values?.day ?? start.day}
            />
          )}
        </FormField>
        <FormField
          name="month"
          id={`${id}-month`}
          label="Month"
          error={errors.month}
        >
          {(control) => (
            <>
              <input type="hidden" name="month" value={month} />
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger {...control} className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthNames.map((name, index) => (
                    <SelectItem key={name} value={String(index + 1)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-leave-year" },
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
