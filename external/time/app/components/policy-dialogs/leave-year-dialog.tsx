import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";

import { useDialogForm, type FormCheck } from "../../lib/dialog-form";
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
import { leaveYearFields } from "../../lib/policies";
import { checkLeaveYear } from "../../lib/policy-checks";
import { waitingPeriodNotesOf } from "../../lib/waiting-period-note";
import { Buttons, FormError } from "../form-parts";
import { FormDialog } from "../form-dialog";
import { titleName, type NamedPolicy } from "./dialog-values";
import { usePageForm } from "./page-form";
import { LeaveYearPreview } from "./leave-year-preview";
import { LeaveYearsMovingNote } from "./leave-years-moving-note";
import { WaitingPeriodNotes } from "./waiting-period-notes";
import { useLeaveYearsMoving } from "../../lib/use-leave-years-moving";
import { atStart, inText } from "../../lib/place-names";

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
  above: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  types: readonly PreviewedType[];
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
  const { fetcher, saving, invalid, server, errors } = useDialogForm(
    close,
    check,
  );
  const checks = useInlineChecks({
    fields: leaveYearFields,
    idPrefix: "leave-year",
    check: checkLeaveYear,
    server,
  });
  const [typed, setTyped] = useState(() => typedLeaveYearOf(leaveYear));
  // Changing any field sets the Policy's own again.
  const [handingBack, setHandingBack] = useState(false);
  const change = (to: Partial<TypedLeaveYear>) => {
    setTyped((current) => ({ ...current, ...to }));
    setHandingBack(false);
  };
  const chosen = leaveYearTyped(typed);
  const moving = useLeaveYearsMoving({ now, typed, action: check?.action });
  const { form } = usePageForm({ saving, invalid, toFix: checks.toFix });
  return (
    <fetcher.Form
      ref={form}
      method="post"
      {...checks.form}
      action={check?.action}
      aria-label="Leave year"
      className="@container flex flex-col gap-4"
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
      <div className="grid gap-4 @2xl:grid-cols-2 @2xl:gap-6">
        <div className="flex min-w-0 flex-col gap-3">
          <FormField {...checks.field("from")} group label="Leave year starts">
            {(control) => (
              <RadioGroup
                {...control}
                name="from"
                required
                value={typed.from}
                onValueChange={(from) =>
                  change({ from: from as TypedLeaveYear["from"] })
                }
              >
                <RadioGroupItem value="date">
                  On the same day for everyone
                </RadioGroupItem>
                <RadioGroupItem value="startDate">
                  By each Worker’s Start date
                </RadioGroupItem>
              </RadioGroup>
            )}
          </FormField>
          {typed.from === "date" && (
            <div className="flex flex-wrap items-start gap-3">
              <FormField
                {...checks.field("day")}
                label="Day"
                hint={`1 to ${mostLeaveYearDay}`}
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
              <FormField {...checks.field("month")} label="Month">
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
          {typed.from === "startDate" && (
            <div>
              <FormField
                {...checks.field("months")}
                label="Starts"
                hint="Each Worker has a Leave year of their own"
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
