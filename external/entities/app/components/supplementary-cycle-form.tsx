import { Button } from "@poc/ui/components/button";
import { FormSection } from "@poc/ui/components/form-section";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { Form, Link, useNavigation } from "react-router";

import { checkPayGroup, type PayGroupField } from "../lib/pay-group-checks";
import type { MilestoneSetKind } from "../lib/milestone-sets";
import type { MilestoneSetOption } from "../lib/pay-group-milestone-sets";
import { useListSearch } from "../lib/search";
import {
  supplementaryCycleFields,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";
import { useLeaveUnsaved } from "../lib/submission-toast";
import type { PayGroupFormErrors } from "./pay-group-form";
import { PayGroupFields } from "./pay-group-fields";

type SupplementaryCycleFormProps = {
  title: string;
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: PayGroupFormErrors;
  legalEntityId: string;
  /** The Pay group the cycle is, or is to be, one of: its Parties pay it. */
  payGroupName: string;
  /** The open Milestone sets of its Pay group's kind, `milestoneSetKind`. */
  milestoneSets: readonly MilestoneSetOption[];
  milestoneSetKind: MilestoneSetKind;
};

/**
 * A Supplementary cycle's fields, to add one to a Pay group: its name,
 * Pay frequency, Period start, Pay date rule and Milestone set, as a Pay
 * group's are asked for, and a note that its Pay group's Parties pay it.
 * The browser checks each field as the Administrator leaves it; the
 * server is the authority. It takes the place of the Legal Entity's page,
 * keeping the list's search: Cancel goes back to its Supplementary cycles
 * tab.
 */
export function SupplementaryCycleForm({
  title,
  invalid,
  legalEntityId,
  payGroupName,
  milestoneSets,
  milestoneSetKind,
}: SupplementaryCycleFormProps) {
  const search = useListSearch();
  useLeaveUnsaved();
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks<PayGroupField>({
    fields: supplementaryCycleFields,
    check: checkPayGroup,
    idPrefix: "supplementary-cycle",
    server: invalid,
  });

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      <input type="hidden" name="intent" value="add" />
      <FormSection title="The supplementary cycle">
        <p className="text-sm text-muted-foreground">
          Paid by {payGroupName}’s parties: its legal entity, account, payroll
          provider and operations team, on their working days
        </p>
        <PayGroupFields
          field={checks.field}
          values={invalid?.values}
          prefillName={false}
          nameHint="Unique within its pay group"
          milestoneSets={milestoneSets}
          milestoneSetKind={milestoneSetKind}
        />
      </FormSection>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
        </Button>
        <Button variant="outline" asChild>
          <Link
            to={{ pathname: supplementaryCyclesTabOf(legalEntityId), search }}
          >
            Cancel
          </Link>
        </Button>
      </div>
    </Form>
  );
}
