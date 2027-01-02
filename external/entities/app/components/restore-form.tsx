import { RestoreButton } from "@poc/ui/patterns/restore-button";
import { useSubmission } from "@poc/ui/react-router";
import { Form } from "react-router";

import type { NameField } from "../lib/record-toasts";

export function RestoreForm({
  nameField,
  name,
}: {
  nameField: NameField;
  name: string;
}) {
  const { running } = useSubmission({ intent: "restore", [nameField]: name });
  return (
    <Form method="post">
      <input type="hidden" name={nameField} value={name} />
      <RestoreButton saving={running} />
    </Form>
  );
}
