import { ArchiveBoxXMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import { Form } from "react-router";

import { askedField } from "../lib/holiday-toasts";

export function RemoveHoliday({
  name,
  added,
}: {
  name: string;
  added: boolean;
}) {
  const removing = useSubmission({ intent: "remove" });
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm">
          <ArchiveBoxXMarkIcon aria-hidden className="size-4" />
          Remove
        </Button>
      }
      verb="Remove"
      record={name}
      text={
        <p>
          It leaves the year’s list but still opens by its link.{" "}
          {added
            ? "You can restore it from Show removed."
            : "Sync won’t bring it back; you can restore it from Show removed."}
        </p>
      }
      {...removing}
      renderForm={({ children, ...props }) => (
        <Form method="post" {...props}>
          <input type="hidden" name="intent" value="remove" />
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name={askedField} />
          {children}
        </Form>
      )}
    />
  );
}
