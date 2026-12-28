import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import { RegionSelect, regionField } from "@poc/ui/components/region-select";
import { FormField } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { Input } from "@poc/ui/components/input";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { countryName, isCountry, type Country } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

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

/** What the action returns for a form that didn't validate. */
export type PayrollProviderFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type PayrollProviderFormProps = {
  title: string;
  /** The Payroll provider to edit, its fields filled in; none to add one. */
  payrollProvider?: PayrollProvider;
  /**
   * Whether the one to edit has an Overseas basis, which a new Country
   * removes (ADR 0118): the form says so once one is chosen.
   */
  hasOverseasBasis?: boolean;
  /** The Country and kind to start with, for a new one, if any. */
  initial?: { country?: Country; kind?: PayrollProviderKind };
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: PayrollProviderFormErrors;
  cancelTo: To;
};

/**
 * A Payroll provider's fields, to add one or edit one: its name,
 * unique within its Country, its kind, Internal or External, as a radio
 * pair, its Country, and its optional Region within it. The browser checks each field as the
 * Administrator leaves it, counting what's left to fix on Save; the server
 * is the authority, and its errors show the same way. Adding one submits
 * `intent` `add`, and its name as `payrollProviderName`, for its toast.
 */
export function PayrollProviderForm({
  title,
  payrollProvider,
  hasOverseasBasis = false,
  initial,
  invalid,
  cancelTo,
}: PayrollProviderFormProps) {
  const saving = useNavigation().state === "submitting";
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
  /** The Country chosen so far, whose Regions the Region field offers. */
  const [chosenCountry, setChosenCountry] = useState(() =>
    country && isCountry(country) ? country : undefined,
  );
  const region = regionField(chosenCountry);
  const regionValue = values ? values.region : payrollProvider?.region;
  const kindField = checks.field("kind");
  const kindHelp = `${kindField.id}-help`;

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!payrollProvider && <input type="hidden" name="intent" value="add" />}
      <FormSection title="The payroll provider">
        <FormField
          {...checks.field("payrollProviderName")}
          label="Name"
          hint="Unique within its country"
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
        {/* A radio pair, so it's a group labelled Kind, not one control. */}
        <div data-field="kind" className="flex flex-col gap-1.5">
          <span
            id={`${kindField.id}-label`}
            className={cn(
              "text-sm leading-none font-medium",
              kindField.error && "text-destructive",
            )}
          >
            Kind
          </span>
          <div
            role="radiogroup"
            aria-labelledby={`${kindField.id}-label`}
            aria-describedby={kindHelp}
            aria-invalid={kindField.error ? true : undefined}
            className="flex gap-6 py-1"
          >
            {payrollProviderKinds.map((each, index) => (
              <label
                key={each}
                className="flex items-center gap-2 text-sm font-normal"
              >
                <input
                  type="radio"
                  name="kind"
                  value={each}
                  // The first takes the field's id, so Save can go to it.
                  id={index === 0 ? kindField.id : undefined}
                  defaultChecked={kind === each}
                  className="size-4 accent-primary"
                />
                {payrollProviderKindNames[each]}
              </label>
            ))}
          </div>
          <p
            id={kindHelp}
            aria-live="polite"
            className={cn(
              "min-h-4 text-xs",
              kindField.error
                ? "font-medium text-destructive"
                : "text-muted-foreground",
            )}
          >
            {kindField.error}
          </p>
        </div>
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
            <Alert role="status">
              <ExclamationTriangleIcon aria-hidden className="size-4" />
              <AlertTitle>
                Changing the country removes the overseas basis, which was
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
