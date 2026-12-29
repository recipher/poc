import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { Input } from "@poc/ui/components/input";
import { RegionSelect, regionField } from "@poc/ui/components/region-select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { isCountry } from "@poc/ui/lib/countries";
import { useState, type ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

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

/** What the action returns for a form that didn't validate. */
export type LegalEntityFormErrors = {
  errors: Partial<Record<Field | PayGroupField, string>>;
  values: Record<string, string>;
};

type LegalEntityFormProps = {
  title: string;
  /** The Legal Entity to edit, its fields filled in; none to add one. */
  legalEntity?: LegalEntity;
  /**
   * Whom it may belong to, besides Internal: the open Accounts, by name.
   * None to edit one, as whom it belongs to never changes.
   */
  accounts?: readonly AccountListing[];
  /** Whom it belongs to to start with: `internal`, an Account's id, or none. */
  belongsTo?: string;
  /**
   * The Payroll providers it may choose: the open ones, by name, and, to
   * edit one, its own, if that's Archived.
   */
  payrollProviders: readonly PayrollProvider[];
  /**
   * The Operations teams it may choose: the open Payroll teams, by name. A
   * Legal Entity's own is one, and never Archived, so it's always among
   * them.
   */
  operationsTeams: readonly OperationsTeam[];
  /**
   * The Milestone sets its first Pay group may name, to add one: the open
   * ones, of both kinds, as whom it belongs to decides which it offers.
   */
  milestoneSets?: readonly MilestoneSetOption[];
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: LegalEntityFormErrors;
  cancelTo: To;
};

/** A line of help under each field, which an error replaces. */
const hints: Partial<Record<Field, string>> = {
  legalName: "As registered",
  registrationNumber: "Unique within its country",
};

/**
 * What's wrong with Edit's input, in the browser: what's wrong with Add's,
 * but for whom it belongs to, which Edit doesn't submit.
 */
function checkEdit(values: Record<string, string>) {
  const errors = checkLegalEntity(values);
  delete errors.belongsTo;
  return errors;
}

/** Add's fields: the Legal Entity's, then its first Pay group's. */
const addFields = [...legalEntityFields, ...payGroupFields];

/** What's wrong with Add's input, in the browser: both parts'. */
function checkAdd(values: Record<string, string>) {
  return { ...checkLegalEntity(values), ...checkPayGroup(values) };
}

/**
 * A Legal Entity's fields, to add or edit one: whom it belongs to, chosen
 * from Internal and the open Accounts to add one, and read-only to edit
 * one, as it never moves; its legal name, Country, Payroll provider, any
 * of `payrollProviders`, its Country's first, its Operations team, any of
 * `operationsTeams`, which an existing one without a team must now choose,
 * and registration number.
 * Adding one asks for its first Pay group too, in a section of its own.
 * The browser checks each field as the Administrator leaves it; the server
 * is the authority, and its errors show the same way.
 */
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
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks<Field | PayGroupField>({
    fields: legalEntity ? legalEntityFields : addFields,
    check: legalEntity ? checkEdit : checkAdd,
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
  /** The Country chosen so far, whose Regions the Region field offers. */
  const [chosenCountry, setChosenCountry] = useState(() =>
    country && isCountry(country) ? country : undefined,
  );
  const region = regionField(chosenCountry);
  /**
   * Whom it belongs to as chosen so far, which decides the kind of
   * Milestone set its first Pay group's are.
   */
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
  /**
   * A text input that offers no suggestions. The `name` stays the field's,
   * as the server reads it.
   */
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
      <FormSection title="The legal entity">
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
              "A legal entity never moves",
            )
          : row("belongsTo", "Belongs to", (control) => (
              <Combobox
                {...control}
                name="belongsTo"
                none="Choose who it belongs to"
                searchPlaceholder="Search accounts"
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
            none="Choose a payroll provider"
            payrollProviders={payrollProviders}
            countryField="country"
            country={country && isCountry(country) ? country : undefined}
            defaultValue={value("payrollProviderId")}
            className="w-full"
          />
        ))}
        {row("operationsTeamId", "Operations team", (control) => (
          <Combobox
            {...control}
            name="operationsTeamId"
            none="Choose an operations team"
            searchPlaceholder="Search operations teams"
            options={operationsTeams.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            defaultValue={value("operationsTeamId")}
            className="w-full"
          />
        ))}
        {row(
          "registrationNumber",
          "Registration number (optional)",
          text("registrationNumber"),
        )}
      </FormSection>
      {!legalEntity && (
        <FormSection title="First pay group">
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
