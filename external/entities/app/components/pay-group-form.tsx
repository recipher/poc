import { Button } from "@poc/ui/components/button";
import { FormSection } from "@poc/ui/components/form-section";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import type { Country } from "@poc/ui/lib/countries";
import { Form, Link, useNavigation } from "react-router";

import {
  checkPayGroup,
  payGroupFields,
  type PayGroupField,
} from "../lib/pay-group-checks";
import type { MilestoneSetKind } from "../lib/milestone-sets";
import type { MilestoneSetOption } from "../lib/pay-group-milestone-sets";
import type { PayGroup, PayGroupStructure } from "../lib/pay-groups";
import type { PayrollProvider } from "../lib/payroll-providers";
import { legalEntitiesPath, useListSearch } from "../lib/search";
import { useLeaveUnsaved } from "../lib/submission-toast";
import { PayGroupFields } from "./pay-group-fields";

export type PayGroupFormErrors = {
  errors: Partial<Record<PayGroupField, string>>;
  values: Record<string, string>;
};

type PayGroupFormProps = {
  title: string;
  payGroup?: PayGroup;
  invalid?: PayGroupFormErrors;
  legalEntityId: string;
  country: Country;
  payrollProviders: readonly PayrollProvider[];
  milestoneSets: readonly MilestoneSetOption[];
  milestoneSetKind: MilestoneSetKind;
  structure?: PayGroupStructure;
};

export function PayGroupForm({
  title,
  payGroup,
  invalid,
  legalEntityId,
  country,
  payrollProviders,
  milestoneSets,
  milestoneSetKind,
  structure,
}: PayGroupFormProps) {
  const search = useListSearch();
  useLeaveUnsaved();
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
      <FormSection title="The pay group">
        <PayGroupFields
          field={checks.field}
          payGroup={payGroup}
          values={invalid?.values}
          payrollProviders={payrollProviders}
          country={country}
          milestoneSets={milestoneSets}
          milestoneSetKind={milestoneSetKind}
          structure={structure}
        />
      </FormSection>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
        </Button>
        <Button variant="outline" asChild>
          <Link
            to={{ pathname: `${legalEntitiesPath}/${legalEntityId}`, search }}
          >
            Cancel
          </Link>
        </Button>
      </div>
    </Form>
  );
}
