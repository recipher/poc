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
  mostWaitingPeriod,
  type WaitingPeriodSetting,
  waitingPeriodText,
  waitingPeriodUnits,
} from "../../lib/policies";

/**
 * A Type's Waiting period in its settings dialog (ADR 0097): left to the
 * layer above (`above`), none, or a length in months, weeks or days with
 * its variant, starting from the Policy's own (`own`). The Default sends
 * nothing for none, as none is what a Type without one has.
 */
export function WaitingPeriodFields({
  isDefault,
  own,
  above,
  values,
  errors,
}: {
  isDefault: boolean;
  own: WaitingPeriodSetting | null | undefined;
  above: WaitingPeriodSetting | null | undefined;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
  const set = own && own !== "none" ? own : undefined;
  const [choice, setChoice] = useState(
    values?.waitingPeriod ??
      (own === "none" ? "none" : set?.unit) ??
      (isDefault ? "none" : "inherit"),
  );
  const [variant, setVariant] = useState(
    values?.waitingPeriodVariant ?? set?.variant ?? "nothingUntilEnd",
  );
  const sends = choice !== "inherit" && (!isDefault || choice !== "none");
  const unit = waitingPeriodUnits.find((each) => each === choice);
  return (
    <>
      <FormField
        name="waitingPeriod"
        id={`${id}-choice`}
        label="Waiting period"
        hint="Once, from the Start date, before any of it is the Worker’s. Changes apply to the whole open Leave year."
        error={errors.waitingPeriod}
      >
        {(control) => (
          <>
            {sends && (
              <input type="hidden" name="waitingPeriod" value={choice} />
            )}
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger
                id={control.id}
                aria-describedby={control["aria-describedby"]}
                aria-invalid={control["aria-invalid"]}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!isDefault && (
                  <SelectItem value="inherit">
                    As above ({waitingPeriodText(above ?? "none")})
                  </SelectItem>
                )}
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="months">In months</SelectItem>
                <SelectItem value="weeks">In weeks</SelectItem>
                <SelectItem value="days">In days</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}
      </FormField>
      {unit && (
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-36">
            <FormField
              name="waitingPeriodLength"
              id={`${id}-length`}
              label="Waiting period length"
              hint={`1 to ${mostWaitingPeriod[unit]} ${unit}`}
              error={errors.waitingPeriodLength}
            >
              {(control) => (
                <Input
                  {...control}
                  name="waitingPeriodLength"
                  type="number"
                  min={1}
                  max={mostWaitingPeriod[unit]}
                  className="w-24"
                  defaultValue={
                    values?.waitingPeriodLength ??
                    (set ? String(set.length) : "")
                  }
                />
              )}
            </FormField>
          </div>
          <div className="min-w-0 flex-1">
            <FormField
              name="waitingPeriodVariant"
              id={`${id}-variant`}
              label="During the Waiting period"
              error={errors.waitingPeriodVariant}
            >
              {(control) => (
                <>
                  <input
                    type="hidden"
                    name="waitingPeriodVariant"
                    value={variant}
                  />
                  <Select value={variant} onValueChange={setVariant}>
                    <SelectTrigger
                      id={control.id}
                      aria-describedby={control["aria-describedby"]}
                      aria-invalid={control["aria-invalid"]}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nothingUntilEnd">
                        Nothing is earned until it ends
                      </SelectItem>
                      <SelectItem value="creditedAtEnd">
                        Earned from the Start date, credited once it’s over
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </>
              )}
            </FormField>
          </div>
        </div>
      )}
    </>
  );
}
