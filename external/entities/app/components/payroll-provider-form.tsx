import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import { RegionSelect, regionField } from "@poc/ui/components/region-select";
import { FormField } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { Input } from "@poc/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { countryName, isCountry, type Country } from "@poc/ui/lib/countries";
import { useSubmission } from "@poc/ui/react-router";
import { useState } from "react";
import { Form, Link, type To } from "react-router";

import {
  checkPayrollProvider,
  payrollProviderFields,
  payrollProviderKindNames,
  payrollProviderKinds,
  type PayrollProvider,
  type PayrollProviderField as Field,
  type PayrollProviderKind,
} from "../lib/payroll-providers";
import { noSuggestions } from "./no-suggestions";

export type PayrollProviderFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type PayrollProviderFormProps = {
  title: string;
  payrollProvider?: PayrollProvider;
  hasOverseasBasis?: boolean;
  initial?: { country?: Country; kind?: PayrollProviderKind };
  invalid?: PayrollProviderFormErrors;
  cancelTo: To;
};

export function PayrollProviderForm({
  title,
  payrollProvider,
  hasOverseasBasis = false,
  initial,
  invalid,
  cancelTo,
}: PayrollProviderFormProps) {
  const { running: saving } = useSubmission({});
  const checks = useInlineChecks<Field>({
    fields: payrollProviderFields,
    check: checkPayrollProvider,
    idPrefix: "payroll-provider",
    server: invalid,
  });
  const values = invalid?.values;
  const name = values ? values.payrollProviderName : payrollProvider?.name;
  const kind = values ? values.kind : (payrollProvider?.kind ?? initial?.kind);
  const country = values
    ? values.country
    : (payrollProvider?.country ?? initial?.country);
  const [chosenCountry, setChosenCountry] = useState(() =>
    country && isCountry(country) ? country : undefined,
  );
  const region = regionField(chosenCountry);
  const regionValue = values ? values.region : payrollProvider?.region;

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!payrollProvider && <input type="hidden" name="intent" value="add" />}
      <FormSection title="The Payroll provider">
        <FormField
          {...checks.field("payrollProviderName")}
          label="Name"
          hint="Unique within its Country"
        >
          {(control) => (
            <Input
              {...control}
              name="payrollProviderName"
              defaultValue={name ?? ""}
              required
              {...noSuggestions}
            />
          )}
        </FormField>
        <FormField {...checks.field("kind")} group label="Kind">
          {(control) => (
            <RadioGroup
              {...control}
              name="kind"
              defaultValue={kind}
              required
              className="flex-row flex-wrap"
            >
              {payrollProviderKinds.map((each) => (
                <RadioGroupItem key={each} value={each}>
                  {payrollProviderKindNames[each]}
                </RadioGroupItem>
              ))}
            </RadioGroup>
          )}
        </FormField>
        <FormField {...checks.field("country")} label="Country">
          {(control) => (
            <CountrySelect
              {...control}
              name="country"
              defaultValue={country && isCountry(country) ? country : undefined}
              required
              className="w-full"
              onValueChange={setChosenCountry}
            />
          )}
        </FormField>
        <FormField {...checks.field("region")} {...region}>
          {(control) => (
            <RegionSelect
              {...control}
              name="region"
              country={chosenCountry}
              defaultValue={regionValue}
              className="w-full"
            />
          )}
        </FormField>
        {hasOverseasBasis &&
          payrollProvider &&
          chosenCountry !== payrollProvider.country && (
            <Alert role="status" tone="warning">
              <AlertTitle>
                Changing the Country removes the Overseas basis, which was
                recorded for {countryName(payrollProvider.country)}.
              </AlertTitle>
            </Alert>
          )}
      </FormSection>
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
