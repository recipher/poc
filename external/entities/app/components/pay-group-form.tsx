import { Button } from "@poc/ui/components/button";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { Form, Link, useNavigation, type To } from "react-router";

import {
  checkPayGroup,
  payGroupFields,
  type PayGroupField,
} from "../lib/pay-group-checks";
import type { PayGroup } from "../lib/pay-groups";
import { PayGroupFields } from "./pay-group-fields";

/** What the action returns for a form that didn't validate. */
export type PayGroupFormErrors = {
  errors: Partial<Record<PayGroupField, string>>;
  values: Record<string, string>;
};

type PayGroupFormProps = {
  title: string;
  /** The Pay group to edit, its fields filled in; none to add one. */
  payGroup?: PayGroup;
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: PayGroupFormErrors;
  cancelTo: To;
};

/**
 * A Pay group's fields, to add one to a Legal Entity or edit one, as Add a
 * legal entity's First pay group asks for them. The browser checks each
 * field as the Administrator leaves it, counting what's left to fix on
 * Save; the server is the authority, and its errors show the same way.
 * Adding one submits `intent` `add`, for its toast.
 */
export function PayGroupForm({
  title,
  payGroup,
  invalid,
  cancelTo,
}: PayGroupFormProps) {
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks<PayGroupField>({
    fields: payGroupFields,
    check: checkPayGroup,
    idPrefix: "pay-group",
    server: invalid,
  });

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!payGroup && <input type="hidden" name="intent" value="add" />}
      <PayGroupFields
        field={checks.field}
        payGroup={payGroup}
        values={invalid?.values}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
        </Button>
        <Button variant="outline" asChild>
          <Link to={cancelTo}>Cancel</Link>
        </Button>
      </div>
    </Form>
  );
}
