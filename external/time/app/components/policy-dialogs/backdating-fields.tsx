import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import { mostBackdatingDays } from "../../lib/policies";
import type { FieldOf } from "./dialog-parts";

export function BackdatingFields({
  backdating,
  onBackdating,
  days,
  field,
}: {
  backdating: string;
  onBackdating: (backdating: string) => void;
  days: string;
  field: FieldOf;
}) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <FormField {...field("backdating")} label="Backdating">
        {(control) => (
          <>
            <input type="hidden" name="backdating" value={backdating} />
            <Select value={backdating} onValueChange={onBackdating}>
              <SelectTrigger {...control}>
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
            {...field("backdatingDays")}
            label="Days back"
            hint={`1 to ${mostBackdatingDays}`}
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
