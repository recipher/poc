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
import { WaitingPeriodNotes } from "./waiting-period-notes";

/**
 * A Type's Waiting period in its settings dialog (ADR 0097): left to the
 * layer above (`above`), none, or a length in months, weeks or days with
 * its variant, starting from the Policy's own (`own`). The Default sends
 * nothing for none, as none is what a Type without one has. Under them, a
 * note where the one chosen doesn't match the Leave year.
 */
export function WaitingPeriodFields({
  isDefault,
  own,
  above,
  values,
  errors,
  noteOf,
}: {
  isDefault: boolean;
  own: WaitingPeriodSetting | null | undefined;
  above: WaitingPeriodSetting | null | undefined;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  /** What to note of the one chosen, if anything (`waitingPeriodNoteOf`). */
  noteOf: (waitingPeriod: WaitingPeriodSetting) => string | undefined;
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
  const [length, setLength] = useState(
    values?.waitingPeriodLength ?? (set ? String(set.length) : ""),
  );
  const sends = choice !== "inherit" && (!isDefault || choice !== "none");
  const unit = waitingPeriodUnits.find((each) => each === choice);
  // Nothing while its length isn't one: saving says what's wrong with it.
  const isLength =
    unit &&
    Number.isInteger(Number(length)) &&
    Number(length) >= 1 &&
    Number(length) <= mostWaitingPeriod[unit];
  const chosen: WaitingPeriodSetting | undefined =
    unit === undefined
      ? choice === "inherit"
        ? (above ?? "none")
        : "none"
      : isLength
        ? {
            length: Number(length),
            unit,
            variant:
              variant === "creditedAtEnd" ? "creditedAtEnd" : "nothingUntilEnd",
          }
        : undefined;
  const note = chosen && noteOf(chosen);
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
        <div className="grid gap-4">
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
                value={length}
                onChange={(event) => setLength(event.target.value)}
              />
            )}
          </FormField>
          <div className="min-w-0">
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
                      // Its longer choice takes two lines on a phone.
                      className="max-w-full text-left whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-9 *:data-[slot=select-value]:line-clamp-none"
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
      {note && <WaitingPeriodNotes notes={[{ typeId: "its", text: note }]} />}
    </>
  );
}
