import { FormField } from "@poc/ui/components/form-field";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";

import { useDialogForm } from "../../lib/dialog-form";
import { standardDayFields } from "../../lib/policies";
import { durationText } from "../../lib/timesheet";
import { checkStandardDay } from "../../lib/policy-checks";
import { Buttons, FormDialog, FormError, NumberInputs } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";

export function StandardDayDialog({
  policy,
  above,
  typesInHours,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  above: { minutes: number; from: NamedPolicy | undefined } | undefined;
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
  const { fetcher, saving, server, errors, values } = useDialogForm(close);
  const checks = useInlineChecks({
    fields: standardDayFields,
    idPrefix: "standard-day",
    check: checkStandardDay,
    server,
  });
  return (
    <fetcher.Form
      method="post"
      {...checks.form}
      aria-label="Standard day"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-standard-day" />
      <FormField
        {...checks.field("standardDay")}
        group
        label="Standard day"
        hint={hint}
      >
        {(control) => (
          <NumberInputs
            control={control}
            inputs={[
              {
                name: "hours",
                label: "Hours",
                max: 24,
                value: minutes === undefined ? "" : Math.floor(minutes / 60),
              },
              {
                name: "minutes",
                label: "Minutes",
                max: 59,
                value: minutes === undefined ? "" : minutes % 60,
              },
            ]}
            values={values}
          />
        )}
      </FormField>
      <p className="text-xs text-muted-foreground">{effect}</p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}

/**
 * What saving a Standard day Recounts, in words: the Time off still to
 * come, in `typesInHours`, of the Policy's Workers with no Working
 * pattern, or nothing where no Type counts in hours.
 */
function standardDayEffect(typesInHours: readonly string[]) {
  if (typesInHours.length === 0) {
    return "No Type counts in hours here, so saving Recounts nothing.";
  }
  const names =
    typesInHours.length === 1
      ? typesInHours[0]
      : `${typesInHours.slice(0, -1).join(", ")} and ${typesInHours.at(-1)}`;
  return `Saving Recounts the Time off still to come in ${names} of this Policy’s Workers with no Working pattern. Days gone keep their count.`;
}
