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

import {
  tickClass,
  useDialogForm,
  type FormCheck,
} from "../../lib/dialog-form";
import type { PreviewedType } from "../../lib/leave-year-preview";
import {
  type LeaveYear,
  leaveYearTyped,
  monthNames,
  monthsAfterStartText,
  mostLeaveYearDay,
  offeredMonthsAfterStart,
  startsItText,
  type TypedLeaveYear,
  typedLeaveYearOf,
} from "../../lib/leave-year-setting";
import { waitingPeriodNotesOf } from "../../lib/waiting-period-note";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";
import { usePageForm } from "./page-form";
import { LeaveYearPreview } from "./leave-year-preview";
import { LeaveYearsMovingNote } from "./leave-years-moving-note";
import { WaitingPeriodNotes } from "./waiting-period-notes";
import { useLeaveYearsMoving } from "../../lib/use-leave-years-moving";
import { atStart, inText } from "../../lib/place-names";

/**
 * Sets when `policy`'s Leave year starts (ADR 0104): on one day and month
 * for everyone, or by each Worker's Start date, on it or up to 11 months
 * after, with a preview of someone's first Leave years by what's chosen and
 * a note where a Type's Waiting period doesn't match it. Below the Default, it says what the
 * layer above gives, and one the Policy sets can be left to the layer above
 * again, once that's saved too. It says how many Workers' Leave years the
 * change moves, and can't be saved while they're being counted.
 */
export function LeaveYearDialog({
  policy,
  above,
  types,
  today,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  /** When the layers above start it, and which Policy says so. */
  above: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  /** The Types the Policy's stack counts per Leave year, for the preview and notes. */
  types: readonly PreviewedType[];
  today: string;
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
      wide
      title={`Leave year in ${titleName(policy)}`}
      description={
        above
          ? `${atStart(inText(above.from.name))} starts it ${startsItText(above.leaveYear)}.`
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
          types={types}
          today={today}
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
  now,
  handBack,
  types,
  today,
  close,
  check,
}: {
  /** What the fields start from. */
  leaveYear: LeaveYear;
  /** When the Leave years of the Policy's Workers start already. */
  now: LeaveYear;
  /** What the layers above give, where it can be left to them again. */
  handBack: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  types: readonly PreviewedType[];
  today: string;
  close: () => void;
  check?: FormCheck<LeaveYear>;
}) {
  const id = useId();
  const { fetcher, saving, invalid, errors } = useDialogForm(close, check);
  const [typed, setTyped] = useState(() => typedLeaveYearOf(leaveYear));
  // Changing any field sets the Policy's own again.
  const [handingBack, setHandingBack] = useState(false);
  const change = (to: Partial<TypedLeaveYear>) => {
    setTyped((current) => ({ ...current, ...to }));
    setHandingBack(false);
  };
  const chosen = leaveYearTyped(typed);
  const moving = useLeaveYearsMoving({ now, typed, action: check?.action });
  const { form } = usePageForm({ saving, invalid });
  const kind = (from: TypedLeaveYear["from"], label: string) => (
    <label className="flex items-center gap-2 text-sm font-medium">
      <input
        type="radio"
        name="from"
        value={from}
        className={tickClass}
        checked={typed.from === from}
        onChange={() => change({ from })}
      />
      {label}
    </label>
  );
  return (
    <fetcher.Form
      ref={form}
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
      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        <div className="flex min-w-0 flex-col gap-3">
          <fieldset className="flex flex-col gap-3">
            <legend className="sr-only">Leave year starts</legend>
            {kind("date", "On the same day for everyone")}
            {typed.from === "date" && (
              <div className="flex flex-wrap items-start gap-3 pl-6">
                <FormField
                  name="day"
                  id={`${id}-day`}
                  label="Day"
                  hint={`1 to ${mostLeaveYearDay}`}
                  error={errors.day}
                >
                  {(control) => (
                    <Input
                      {...control}
                      name="day"
                      type="number"
                      min={1}
                      max={mostLeaveYearDay}
                      className="w-20"
                      value={typed.day}
                      onChange={(event) => change({ day: event.target.value })}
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
                      <input type="hidden" name="month" value={typed.month} />
                      <Select
                        value={typed.month}
                        onValueChange={(month) => change({ month })}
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
            )}
            {kind("startDate", "By each Worker’s Start date")}
            {typed.from === "startDate" && (
              <div className="pl-6">
                <FormField
                  name="months"
                  id={`${id}-months`}
                  label="Starts"
                  hint="Each Worker has a Leave year of their own"
                  error={errors.months}
                >
                  {(control) => (
                    <>
                      <input type="hidden" name="months" value={typed.months} />
                      <Select
                        value={typed.months}
                        onValueChange={(months) => change({ months })}
                      >
                        <SelectTrigger {...control} className="w-48">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {offeredMonthsAfterStart.map((months) => (
                            <SelectItem key={months} value={String(months)}>
                              {monthsAfterStartText(months)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </FormField>
              </div>
            )}
          </fieldset>
          <FormError>{errors.from}</FormError>
          {handBack && handingBack && (
            <p className="text-xs text-muted-foreground">
              Saving leaves it to {inText(handBack.from.name)}.
            </p>
          )}
          <LeaveYearsMovingNote {...moving} />
          {chosen && (
            <WaitingPeriodNotes notes={waitingPeriodNotesOf(types, chosen)} />
          )}
        </div>
        <LeaveYearPreview leaveYear={chosen} types={types} today={today} />
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons
        saving={saving}
        waiting={moving.counting}
        label={check ? "Done" : "Save"}
        onCancel={close}
      >
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => {
              setTyped(typedLeaveYearOf(handBack.leaveYear));
              setHandingBack(true);
            }}
          >
            Use {inText(handBack.from.name)}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}
