import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { Form, useNavigation } from "react-router";

import {
  checkNote,
  mostNoteCharacters,
  noteFields,
  type NoteField,
} from "../lib/account-checks";

/** What the action returns for a Note that didn't validate. */
export type NoteFormErrors = {
  errors: Partial<Record<NoteField, string>>;
  values: Record<string, string>;
};

/**
 * The form that adds a Note. The browser checks its text on Add; the server
 * is the authority, and its error shows the same way, with what was typed
 * kept. Keyed by `useNotesAdded`, it starts empty again once one is added.
 */
export function NoteForm({
  name,
  invalid,
}: {
  /** The Account's name, for an error toast to name. */
  name: string;
  /** The last submission's error and input, if it didn't validate. */
  invalid?: NoteFormErrors;
}) {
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
    <Form method="post" className="flex flex-col gap-2" {...checks.form}>
      <input type="hidden" name="name" value={name} />
      <FormField
        {...checks.field("text")}
        label="Add a note"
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
        Add note
      </Button>
    </Form>
  );
}
