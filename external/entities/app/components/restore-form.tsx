import { ArrowUturnLeftIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Form } from "react-router";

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
