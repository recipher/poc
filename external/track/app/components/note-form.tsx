import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useOwnFormAction } from "@poc/ui/react-router";
import { Form, useNavigation } from "react-router";

import {
  checkNote,
  mostNoteCharacters,
  type NoteField,
  noteFields,
} from "../lib/notes";

export type NoteFormErrors = {
  errors: Partial<Record<NoteField, string>>;
  values: Record<string, string>;
};

export function NoteForm({ invalid }: { invalid?: NoteFormErrors }) {
  const navigation = useNavigation();
  const adding =
    navigation.state === "submitting" && navigation.formData?.has("text");
  const checks = useInlineChecks({
    fields: noteFields,
    check: checkNote,
    idPrefix: "note",
    server: invalid,
  });

  return (
    <Form
      method="post"
      action={useOwnFormAction()}
      className="flex flex-col gap-2"
      {...checks.form}
    >
      <FormField
        {...checks.field("text")}
        label="Add a Note"
        hint={`Plain text, up to ${mostNoteCharacters.toLocaleString("en-GB")} characters`}
      >
        {(control) => (
          <Textarea
            {...control}
            name="text"
            defaultValue={invalid?.values.text ?? ""}
            rows={3}
          />
        )}
      </FormField>
      <Button type="submit" size="sm" className="self-start" disabled={adding}>
        Add Note
      </Button>
    </Form>
  );
}
