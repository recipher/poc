import { Button } from "@poc/ui/components/button";
import { FormSection } from "@poc/ui/components/form-section";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useLeaveUnsaved, useSubmission } from "@poc/ui/react-router";
import { Form, Link } from "react-router";

import { checkPayGroup, type PayGroupField } from "../lib/pay-group-checks";
import type { MilestoneSetKind } from "../lib/milestone-sets";
import type { MilestoneSetOption } from "../lib/pay-group-milestone-sets";
import type { PayGroupStructure } from "../lib/pay-groups";
import { useListSearch } from "../lib/search";
import {
  supplementaryCycleFields,
  supplementaryCycleFixedHint,
  supplementaryCyclesTabOf,
  type SupplementaryCycle,
} from "../lib/supplementary-cycles";
import type { PayGroupFormErrors } from "./pay-group-form";
import { PayGroupFields } from "./pay-group-fields";

type SupplementaryCycleFormProps = {
  title: string;
  cycle?: SupplementaryCycle;
  invalid?: PayGroupFormErrors;
  legalEntityId: string;
  payGroupName: string;
  milestoneSets: readonly MilestoneSetOption[];
  milestoneSetKind: MilestoneSetKind;
  structure?: PayGroupStructure;
};

export function SupplementaryCycleForm({
  title,
  cycle,
  invalid,
  legalEntityId,
  payGroupName,
  milestoneSets,
  milestoneSetKind,
  structure,
}: SupplementaryCycleFormProps) {
  const search = useListSearch();
  useLeaveUnsaved();
  const { running: saving } = useSubmission({});
  const checks = useInlineChecks<PayGroupField>({
    fields: supplementaryCycleFields,
    check: checkPayGroup,
    idPrefix: "supplementary-cycle",
    server: invalid,
  });

  return (
    <Form
      method="post"
      aria-label={title}
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!cycle && <input type="hidden" name="intent" value="add" />}
      <FormSection title="The Supplementary cycle">
        <p className="text-sm text-muted-foreground">
          Paid by {payGroupName}’s Parties: its Legal Entity, Account, Payroll
          provider and Operations team, on their Working days
        </p>
        <PayGroupFields
          field={checks.field}
          payGroup={cycle}
          values={invalid?.values}
          prefillName={false}
          nameHint="Unique within its Pay group"
          milestoneSets={milestoneSets}
          milestoneSetKind={milestoneSetKind}
          structure={structure}
          fixedHint={supplementaryCycleFixedHint}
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
