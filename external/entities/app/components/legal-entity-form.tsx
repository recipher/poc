import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { Input } from "@poc/ui/components/input";
import { RegionSelect, regionField } from "@poc/ui/components/region-select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { isCountry } from "@poc/ui/lib/countries";
import { useSubmission } from "@poc/ui/react-router";
import { useState, type ReactNode } from "react";
import { Form, Link, type To } from "react-router";

import type {
  AccountListing,
  LegalEntity,
} from "../data/legal-entities.server";
import {
  checkLegalEntity,
  legalEntityFields,
  type LegalEntityField as Field,
} from "../lib/legal-entity-checks";
import {
  checkPayGroup,
  payGroupFields,
  type PayGroupField,
} from "../lib/pay-group-checks";
import {
  milestoneSetKindOf,
  type MilestoneSetOption,
} from "../lib/pay-group-milestone-sets";
import type { OperationsTeam } from "../lib/operations-teams";
import type { PayrollProvider } from "../lib/payroll-providers";
import { noSuggestions } from "./no-suggestions";
import { PayGroupFields } from "./pay-group-fields";
import { PayrollProviderPicker } from "./payroll-provider-picker";

export type LegalEntityFormErrors = {
  errors: Partial<Record<Field | PayGroupField, string>>;
  values: Record<string, string>;
};

type LegalEntityFormProps = {
  title: string;
  legalEntity?: LegalEntity;
  accounts?: readonly AccountListing[];
  belongsTo?: string;
  payrollProviders: readonly PayrollProvider[];
  /** Left out for whoever may not choose one: it's shown instead. */
  operationsTeams?: readonly OperationsTeam[];
  milestoneSets?: readonly MilestoneSetOption[];
  invalid?: LegalEntityFormErrors;
  cancelTo: To;
};

const hints: Partial<Record<Field, string>> = {
  legalName: "As registered",
  registrationNumber: "Unique within its Country",
};

function checkEdit(values: Record<string, string>) {
  const errors = checkLegalEntity(values);
  delete errors.belongsTo;
  return errors;
}

function checkTeamEdit(values: Record<string, string>) {
  const errors = checkEdit(values);
  delete errors.operationsTeamId;
  return errors;
}

const addFields = [...legalEntityFields, ...payGroupFields];

function checkAdd(values: Record<string, string>) {
  return { ...checkLegalEntity(values), ...checkPayGroup(values) };
}

export function LegalEntityForm({
  title,
  legalEntity,
  accounts = [],
  belongsTo,
  payrollProviders,
  operationsTeams,
  milestoneSets = [],
  invalid,
  cancelTo,
}: LegalEntityFormProps) {
  const { running: saving } = useSubmission({});
  const checks = useInlineChecks<Field | PayGroupField>({
    fields: legalEntity ? legalEntityFields : addFields,
    check: !legalEntity
      ? checkAdd
      : operationsTeams
        ? checkEdit
        : checkTeamEdit,
    idPrefix: "legal-entity",
    server: invalid,
  });
  const value = (field: Field) =>
    invalid
      ? invalid.values[field]
      : field === "belongsTo"
        ? undefined
        : field === "payrollProviderId"
          ? legalEntity?.payrollProvider.id
          : field === "operationsTeamId"
            ? legalEntity?.operationsTeam?.id
            : (legalEntity?.[field] ?? undefined);
  const country = value("country");
  const [chosenCountry, setChosenCountry] = useState(() =>
    country && isCountry(country) ? country : undefined,
  );
  const region = regionField(chosenCountry);
  const [chosenBelongsTo, setChosenBelongsTo] = useState(
    value("belongsTo") ?? belongsTo,
  );

  const row = (
    field: Field,
    label: string,
    control: (control: FieldControl) => ReactNode,
    hint = hints[field],
  ) => (
    <FormField
      {...checks.field(field)}
      label={label}
      hint={hint}
      children={control}
    />
  );
  const text =
    (field: Field, props: React.ComponentProps<typeof Input> = {}) =>
    (control: FieldControl) => (
      <Input
        {...control}
        name={field}
        defaultValue={value(field) ?? ""}
        {...noSuggestions}
        {...props}
      />
    );

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!legalEntity && <input type="hidden" name="intent" value="add" />}
      <FormSection title="The Legal Entity">
        {legalEntity
          ? row(
              "belongsTo",
              "Belongs to",
              // Not submitted: it never changes.
              (control) => (
                <Input
                  {...control}
                  value={legalEntity.belongsTo?.name ?? "Internal"}
                  readOnly
                />
              ),
              "A Legal Entity never moves",
            )
          : row("belongsTo", "Belongs to", (control) => (
              <Combobox
                {...control}
                name="belongsTo"
                none="Choose who it belongs to"
                searchPlaceholder="Search Accounts"
                options={[
                  { value: "internal", label: "Internal" },
                  ...accounts.map(({ id, name }) => ({
                    value: id,
                    label: name,
                  })),
                ]}
                defaultValue={value("belongsTo") ?? belongsTo}
                className="w-full"
                onValueChange={(chosen) =>
                  setChosenBelongsTo(chosen || undefined)
                }
              />
            ))}
        {row("legalName", "Legal name", text("legalName", { required: true }))}
        {row("country", "Country", (control) => (
          <CountrySelect
            {...control}
            name="country"
            defaultValue={country && isCountry(country) ? country : undefined}
            required
            className="w-full"
            onValueChange={setChosenCountry}
          />
        ))}
        {row(
          "region",
          region.label,
          (control) => (
            <RegionSelect
              {...control}
              name="region"
              country={chosenCountry}
              defaultValue={value("region")}
              className="w-full"
            />
          ),
          region.hint,
        )}
        {row("payrollProviderId", "Payroll provider", (control) => (
          <PayrollProviderPicker
            {...control}
            name="payrollProviderId"
            none="Choose a Payroll provider"
            payrollProviders={payrollProviders}
            countryField="country"
            country={country && isCountry(country) ? country : undefined}
            defaultValue={value("payrollProviderId")}
            className="w-full"
          />
        ))}
        {operationsTeams
          ? row("operationsTeamId", "Operations team", (control) => (
              <Combobox
                {...control}
                name="operationsTeamId"
                none="Choose an Operations team"
                searchPlaceholder="Search Operations teams"
                options={operationsTeams.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                defaultValue={value("operationsTeamId")}
                className="w-full"
              />
            ))
          : row(
              "operationsTeamId",
              "Operations team",
              // Not submitted: it isn't theirs to change.
              (control) => (
                <Input
                  {...control}
                  value={legalEntity?.operationsTeam?.name ?? "None yet"}
                  readOnly
                />
              ),
              "Only an Administrator can change it",
            )}
        {row(
          "registrationNumber",
          "Registration number (optional)",
          text("registrationNumber"),
        )}
      </FormSection>
      {!legalEntity && (
        <FormSection title="First Pay group">
          <PayGroupFields
            field={checks.field}
            values={invalid?.values}
            payrollProviders={payrollProviders}
            countryField="country"
            country={country && isCountry(country) ? country : undefined}
            milestoneSets={milestoneSets}
            milestoneSetKind={
              chosenBelongsTo === undefined
                ? undefined
                : milestoneSetKindOf(
                    chosenBelongsTo === "internal" ? null : chosenBelongsTo,
                  )
            }
          />
        </FormSection>
      )}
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
