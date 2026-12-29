import { ArrowUturnLeftIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Form } from "react-router";

/**
 * An Archived record's Restore button. It posts `intent=restore` to the
 * page's own action, with the record's `name` as `nameField`, for the
 * toast. Restoring is quick to undo, so it doesn't ask.
 */
export function RestoreForm({
  nameField,
  name,
}: {
  nameField: string;
  name: string;
}) {
  return (
    <Form method="post">
      <input type="hidden" name={nameField} value={name} />
      <Button
        type="submit"
        name="intent"
        value="restore"
        variant="outline"
        size="sm"
      >
        <ArrowUturnLeftIcon aria-hidden className="size-4" />
        Restore
      </Button>
    </Form>
  );
}
