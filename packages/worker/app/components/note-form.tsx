import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Textarea } from "@poc/ui/components/textarea";
import { useEffect, useRef } from "react";
import {
  Form,
  useActionData,
  useFormAction,
  useNavigation,
} from "react-router";

import { actionTargetOf } from "../lib/submission-toast";

/** What the Notes action returns for a Note that didn't validate. */
export type NoteFormErrors = {
  errors: { text?: string };
  values: { text?: string };
};

/**
 * The form at the top of a Worker's Notes tab, to add a Note. Its error,
 * the server's, shows under the text in place of its hint, and the text
 * stays as it was typed. Once a Note is added it clears, ready for another.
 * It submits the Worker's `name`, for a failure's toast.
 */
export function NoteForm({
  name,
  invalid,
}: {
  name: string;
  invalid?: NoteFormErrors;
}) {
  const form = useRef<HTMLFormElement>(null);
  const navigation = useNavigation();
  const action = actionTargetOf(useFormAction());
  const actionData = useActionData();
  const adding =
    navigation.state === "submitting" &&
    actionTargetOf(navigation.formAction) === action;
  // Whether this form's submission is under way, until it ends.
  const submitted = useRef(false);

  useEffect(() => {
    if (adding) {
      submitted.current = true;
      return;
    }
    if (!submitted.current || navigation.state !== "idle") return;
    submitted.current = false;
    // Added, and redirected back here: nothing came back to show.
    if (actionData == null) form.current?.reset();
  }, [adding, navigation.state, actionData]);

  return (
    <Form method="post" ref={form} className="flex flex-col gap-2">
      <input type="hidden" name="name" value={name} />
      <FormField
        name="text"
        id="note-text"
        label="Add a note"
        hint="Plain text, up to 2,000 characters"
        error={invalid?.errors.text}
      >
        {(control) => (
          <Textarea
            {...control}
            name="text"
            defaultValue={invalid?.values.text}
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
