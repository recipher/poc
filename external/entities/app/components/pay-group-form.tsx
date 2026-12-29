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
  /** The Legal Entity the Pay group is, or is to be, one of. */
  legalEntityId: string;
  /** The Legal Entity's Country, whose Payroll providers come first. */
  country: Country;
  /**
   * The Payroll providers it may name as its own: the open ones, and, to
   * edit one, its own, if that's Archived.
   */
  payrollProviders: readonly PayrollProvider[];
  /**
   * The Milestone sets it may name: the open ones of its Legal Entity's
   * kind, `milestoneSetKind`, and, to edit one, its own, if that's
   * Archived.
   */
  milestoneSets: readonly MilestoneSetOption[];
  milestoneSetKind: MilestoneSetKind;
  /** To edit one, what its Schedules make of the form (ADR 0060). */
  structure?: PayGroupStructure;
};

/**
 * A Pay group's fields, to add one to a Legal Entity or edit one, as Add a
 * legal entity's First pay group asks for them. The browser checks each
 * field as the Administrator leaves it, counting what's left to fix on
 * Save; the server is the authority, and its errors show the same way.
 * Adding one submits `intent` `add`, for its toast. It takes the place of
 * the Legal Entity's page, beside the list, keeping the list's search:
 * Cancel goes back to its page, as a save its Archive overtook does
 * (`useLeaveUnsaved`).
 */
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
