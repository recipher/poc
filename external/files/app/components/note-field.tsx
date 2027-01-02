import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";

import { maxRecallNoteLength } from "../lib/recalling";
import type { FieldProps } from "./save-form";

export function NoteField({
  field,
  label = "Note (optional)",
  hint,
  required,
}: {
  field: FieldProps;
  label?: string;
  hint?: string;
  required?: boolean;
}) {
  return (
    <FormField {...field} label={label} hint={hint}>
      {(control) => (
        <Textarea
          {...control}
          name={field.name}
          required={required}
          maxLength={maxRecallNoteLength}
        />
      )}
    </FormField>
  );
}
