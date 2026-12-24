import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId } from "react";

import { mostBackdatingDays } from "../../lib/policies";

/**
 * Whether a Type may be backdated, and by how many days. They share a line,
 * each a FormField, so their labels, controls and hints line up.
 */
export function BackdatingFields({
  backdating,
  onBackdating,
  days,
  errors,
}: {
  backdating: string;
  onBackdating: (backdating: string) => void;
  /** The days back it starts from. */
  days: string;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-start gap-3">
      <FormField
        name="backdating"
        id={`${id}-backdating`}
        label="Backdating"
        error={errors.backdating}
      >
        {(control) => (
          <>
            <input type="hidden" name="backdating" value={backdating} />
            <Select value={backdating} onValueChange={onBackdating}>
              <SelectTrigger
                id={control.id}
                aria-describedby={control["aria-describedby"]}
                aria-invalid={control["aria-invalid"]}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not allowed</SelectItem>
                <SelectItem value="days">Allowed up to some days</SelectItem>
                <SelectItem value="unlimited">
                  Allowed, with no limit
                </SelectItem>
              </SelectContent>
            </Select>
          </>
        )}
      </FormField>
      {backdating === "days" && (
        <div className="w-24">
          <FormField
            name="backdatingDays"
            id={`${id}-days`}
            label="Days back"
            hint={`1 to ${mostBackdatingDays}`}
            error={errors.backdatingDays}
          >
            {(control) => (
              <Input
                {...control}
                name="backdatingDays"
                type="number"
                min={1}
                max={mostBackdatingDays}
                className="w-24"
                defaultValue={days}
              />
            )}
          </FormField>
        </div>
      )}
    </div>
  );
}
