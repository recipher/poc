import type { Noun } from "@poc/ui/lib/noun";
import { ArchiveDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import type { ReactNode } from "react";
import { Form } from "react-router";

import type { NameField } from "../lib/record-toasts";

/** Asks before it Archives a record of Entities', named in its form's `nameField`. */
export function ArchiveRecord({
  noun,
  nameField,
  name,
  effects,
}: {
  noun: Noun;
  nameField: NameField;
  name: string;
  effects?: ReactNode;
}) {
  // By its name too, as a tab beneath can Archive something else.
  const archiving = useSubmission({ intent: "archive", [nameField]: name });
  return (
    <ArchiveDialog
      noun={noun}
      name={name}
      effects={effects}
      {...archiving}
      renderForm={({ children, ...props }) => (
        <Form method="post" {...props}>
          <input type="hidden" name="intent" value="archive" />
          <input type="hidden" name={nameField} value={name} />
          {children}
        </Form>
      )}
    />
  );
}
