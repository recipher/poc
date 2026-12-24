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
import { LeaveYearsMovingNote } from "./leave-years-moving-note";

/**
 * Sets when `policy`'s Leave year starts: a day and a month. Below the
 * Default, it says what the layer above gives, and one the Policy sets can
 * be left to the layer above again, once that's saved too. Before saving, it
 * says how many Workers' Leave years the change moves.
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
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Leave year in ${titleName(policy)}`}
      description={
        above
          ? `${above.from.name} starts it on ${leaveYearText(above.leaveYear)}.`
          : undefined
      }
    >
      {open && (
        <LeaveYearForm
          // The Default always has one; below it, the layer above's to start from.
          leaveYear={policy.leaveYear ?? above!.leaveYear}
          // One being set up moves its Workers from what the layer above gives.
          now={(check ? undefined : policy.leaveYear) ?? above!.leaveYear}
          handBack={!check && policy.leaveYear ? above : undefined}
          close={close}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/**
 * The day and month the form shows for `leaveYear`, all it can set: 1
 * January for one by the Start date.
 */
const dayAndMonthOf = (leaveYear: LeaveYear) =>
  leaveYear.from === "startDate" ? { day: 1, month: 1 } : leaveYear;

/** The form inside `LeaveYearDialog`, or, with `check`, checking its fields. */
function LeaveYearForm({
  leaveYear,
  now,
  handBack,
  close,
  check,
}: {
  /** What the fields start from. */
  leaveYear: LeaveYear;
  /** When the Leave years of the Policy's Workers start already. */
  now: LeaveYear;
  /** What the layers above give, where it can be left to them again. */
  handBack: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  close: () => void;
  check?: FormCheck<LeaveYear>;
}) {
  const id = useId();
  const { fetcher, saving, errors } = useDialogForm(close, check);
  const start = dayAndMonthOf(leaveYear);
  const [day, setDay] = useState(String(start.day));
  const [month, setMonth] = useState(String(start.month));
  // Choosing either field sets the Policy's own again.
  const [handingBack, setHandingBack] = useState(false);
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
        value={
          check
            ? "check-leave-year"
            : handingBack
              ? "clear-leave-year"
              : "set-leave-year"
        }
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
              value={day}
              onChange={(event) => {
                setDay(event.target.value);
                setHandingBack(false);
              }}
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
              <Select
                value={month}
                onValueChange={(chosen) => {
                  setMonth(chosen);
                  setHandingBack(false);
                }}
              >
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
      {handBack && handingBack && (
        <p className="text-xs text-muted-foreground">
          Saving leaves it to {handBack.from.name}.
        </p>
      )}
      <LeaveYearsMovingNote
        now={now}
        leaveYear={{ day, month }}
        action={check?.action}
      />
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => {
              const above = dayAndMonthOf(handBack.leaveYear);
              setDay(String(above.day));
              setMonth(String(above.month));
              setHandingBack(true);
            }}
          >
            Use {handBack.from.name}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}
