import { FormField } from "@poc/ui/components/form-field";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";

import {
  type FullTimeWeek,
  fullTimeWeekFields,
  fullTimeWeekText,
} from "../../lib/policies";
import { useDialogForm } from "../../lib/dialog-form";
import { checkFullTimeWeek } from "../../lib/policy-checks";
import { Buttons, FormDialog, FormError, NumberInputs } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";
import { atStart, inText } from "../../lib/place-names";

export function FullTimeWeekDialog({
  policy,
  above,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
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
  const { fetcher, saving, server, errors, values } = useDialogForm(close);
  const checks = useInlineChecks({
    fields: fullTimeWeekFields,
    idPrefix: "full-time-week",
    check: checkFullTimeWeek,
    server,
  });
  const given = (of: (week: FullTimeWeek) => number) =>
    fullTimeWeek ? of(fullTimeWeek) : "";
  return (
    <fetcher.Form
      method="post"
      {...checks.form}
      aria-label="Full-time week"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-full-time-week" />
      <FormField
        {...checks.field("fullTimeWeek")}
        group
        label="Full-time week"
        hint="1 to 7 days, and the hours a week they come to. Leave all blank to take the layer above’s."
      >
        {(control) => (
          <NumberInputs
            control={control}
            inputs={[
              {
                name: "days",
                label: "Days a week",
                max: 7,
                value: given(({ days }) => days),
              },
              {
                name: "hours",
                label: "Hours",
                max: 168,
                value: given(({ minutes }) => Math.floor(minutes / 60)),
              },
              {
                name: "minutes",
                label: "Minutes",
                max: 59,
                value: given(({ minutes }) => minutes % 60),
              },
            ]}
            values={values}
          />
        )}
      </FormField>
      <p className="text-xs text-muted-foreground">
        Allowances pro-rated by Working pattern move at once; nothing already
        counted changes.
      </p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
