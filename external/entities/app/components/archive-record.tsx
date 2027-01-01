import type { Noun } from "@poc/ui/lib/noun";
import { ArchiveDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import type { ComponentProps } from "react";
import { Form } from "react-router";

import type { NameField } from "../lib/record-toasts";

/** What the dialog takes as it is: its own sentences, and how a menu opens it. */
type Passed<Props> = Props extends unknown
  ? Omit<Props, "noun" | "name" | "running" | "error" | "renderForm">
  : never;

const noFields = {};

/**
 * Asks before it Archives a record of Entities', named in its form's `nameField`.
 * `fields` are any others its route needs to find it.
 */
export function ArchiveRecord({
  noun,
  nameField,
  name,
  fields = noFields,
  ...dialog
}: {
  noun: Noun;
  nameField: NameField;
  name: string;
  fields?: Record<string, string>;
} & Passed<ComponentProps<typeof ArchiveDialog>>) {
  // By its name too, as a tab beneath can Archive something else.
  const archiving = useSubmission({
    intent: "archive",
    [nameField]: name,
    ...fields,
  });
  return (
    <ArchiveDialog
      noun={noun}
      name={name}
      {...dialog}
      {...archiving}
      renderForm={({ children, ...props }) => (
        <Form method="post" {...props}>
          <input type="hidden" name="intent" value="archive" />
          <input type="hidden" name={nameField} value={name} />
          {Object.entries(fields).map(([field, value]) => (
            <input key={field} type="hidden" name={field} value={value} />
          ))}
          {children}
        </Form>
      )}
    />
  );
}
