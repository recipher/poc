import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import type { ReactNode } from "react";
import { Form } from "react-router";

import type { NameField } from "../lib/record-toasts";

/**
 * A button that asks before it takes `record` away: its form submits `intent`, and
 * `value` as its `field`. Its button is red only when it's `irreversible`: most can
 * be added again.
 */
export function Remove({
  button = "Remove",
  record,
  field,
  value = record,
  intent,
  text,
  irreversible,
  className,
}: {
  button?: string;
  record: string;
  field: NameField;
  value?: string;
  intent: string;
  text: ReactNode;
  irreversible?: boolean;
  className?: string;
}) {
  const removing = useSubmission({ intent, [field]: value });
  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="outline"
          size="sm"
          className={className}
          aria-label={button === "Remove" ? `Remove ${record}` : undefined}
        >
          {button}
        </Button>
      }
      verb="Remove"
      record={record}
      text={<p>{text}</p>}
      irreversible={irreversible}
      {...removing}
      renderForm={({ children, ...props }) => (
        <Form method="post" {...props}>
          <input type="hidden" name="intent" value={intent} />
          <input type="hidden" name={field} value={value} />
          {children}
        </Form>
      )}
    />
  );
}
