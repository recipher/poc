import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";

import type { FieldProps } from "./save-form";

/** One reason of a few, sent as the field's own name. */
export function Reasons<Reason extends string>({
  field,
  label,
  labels,
  onChange,
}: {
  field: FieldProps;
  label: string;
  labels: Readonly<Record<Reason, string>>;
  onChange?: (reason: Reason) => void;
}) {
  return (
    <FormField {...field} group label={label}>
      {(control) => (
        <RadioGroup
          {...control}
          name={field.name}
          required
          onValueChange={(value) => onChange?.(value as Reason)}
        >
          {(Object.keys(labels) as Reason[]).map((reason) => (
            <RadioGroupItem key={reason} value={reason}>
              {labels[reason]}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      )}
    </FormField>
  );
}
