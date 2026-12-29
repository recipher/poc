import { Input } from "@poc/ui/components/input";
import { useId } from "react";

import { fullTimeWeekText, type FullTimeWeek } from "../../lib/policies";
import { useDialogForm } from "../../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";
import { atStart, inText } from "../../lib/place-names";

/**
 * Sets what `policy` takes as full-time, days a week and hours a week
 * together, which Working patterns are measured against to pro-rate an
 * Allowance. Both blank leave it to the layer above, or, where none sets
 * it, the Working week × Standard day.
 */
export function FullTimeWeekDialog({
  policy,
  above,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /**
   * What the layers above make it, the Policy that says so, and their
   * Standard day, for the Working week × Standard day where none does.
   */
  above:
    | {
        fullTimeWeek: FullTimeWeek | null;
        from: NamedPolicy | undefined;
        standardDay: number;
      }
    | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "What a Working pattern is measured against to pro-rate an Allowance: days a week for Types counted in days, hours a week for those in hours.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Full-time week in ${titleName(policy)}`}
      description={
        above
          ? `${meaning} ${
              above.from
                ? `${atStart(inText(above.from.name))} gives ${fullTimeWeekText(above.fullTimeWeek, above.standardDay)}.`
                : `Unset, it’s the ${fullTimeWeekText(null, above.standardDay)}.`
            }`
          : `${meaning} Unset, it’s each Country’s Working week × the Standard day.`
      }
    >
      {open && (
        <FullTimeWeekForm fullTimeWeek={policy.fullTimeWeek} close={close} />
      )}
    </FormDialog>
  );
}

/** The form inside `FullTimeWeekDialog`. */
function FullTimeWeekForm({
  fullTimeWeek,
  close,
}: {
  /** The Policy's own Full-time week, if it sets one. */
  fullTimeWeek: FullTimeWeek | null;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const field = (
    name: "days" | "hours" | "minutes",
    label: string,
    max: number,
    value: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={`${id}-${name}`}
        name={name}
        type="number"
        min={0}
        max={max}
        className="w-20"
        aria-invalid={errors.fullTimeWeek ? true : undefined}
        aria-describedby={`${id}-hint`}
        defaultValue={values?.[name] ?? value}
      />
    </div>
  );
  const given = (of: (week: FullTimeWeek) => number) =>
    fullTimeWeek ? String(of(fullTimeWeek)) : "";
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by the fields.
      noValidate
      aria-label="Full-time week"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-full-time-week" />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Full-time week</legend>
        <div className="flex items-start gap-3">
          {field(
            "days",
            "Days a week",
            7,
            given(({ days }) => days),
          )}
          {field(
            "hours",
            "Hours",
            168,
            given(({ minutes }) => Math.floor(minutes / 60)),
          )}
          {field(
            "minutes",
            "Minutes",
            59,
            given(({ minutes }) => minutes % 60),
          )}
        </div>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          1 to 7 days, and the hours a week they come to. Leave all blank to
          take the layer above’s.
        </p>
        {errors.fullTimeWeek && (
          <p className="text-xs font-medium text-destructive">
            {errors.fullTimeWeek}
          </p>
        )}
      </fieldset>
      <p className="text-xs text-muted-foreground">
        Allowances pro-rated by Working pattern move at once; nothing already
        counted changes.
      </p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
