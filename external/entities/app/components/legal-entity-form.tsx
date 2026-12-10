import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { isCountry } from "@poc/ui/lib/countries";
import type { ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import type { AccountListing } from "../data/legal-entities.server";
import {
  checkLegalEntity,
  legalEntityFields,
  type LegalEntityField as Field,
} from "../lib/legal-entity-checks";

/** What the action returns for a form that didn't validate. */
export type LegalEntityFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type LegalEntityFormProps = {
  title: string;
  /**
   * Whom it may belong to, besides Internal: the open Accounts, by name.
   */
  accounts: readonly AccountListing[];
  /** Whom it belongs to to start with: `internal`, an Account's id, or none. */
  belongsTo?: string;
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
 * A Legal Entity's fields, to add one: whom it belongs to, chosen from
 * Internal and the open Accounts, its legal name, Country and registration
 * number. The browser checks each field as the Administrator leaves it; the
 * server is the authority, and its errors show the same way.
 */
export function LegalEntityForm({
  title,
  accounts,
  belongsTo,
  invalid,
  cancelTo,
}: LegalEntityFormProps) {
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks({
    fields: legalEntityFields,
    check: checkLegalEntity,
    idPrefix: "legal-entity",
    server: invalid,
  });
  const value = (field: Field) => invalid?.values[field];
  const country = value("country");

  const row = (
    field: Field,
    label: string,
    control: (control: FieldControl) => ReactNode,
  ) => (
    <FormField
      {...checks.field(field)}
      label={label}
      hint={hints[field]}
      children={control}
    />
  );
  /**
   * A text input. Its `autoComplete` is a token browsers don't know, so
   * they don't offer the Administrator's own details.
   */
  const text =
    (field: Field, props: React.ComponentProps<typeof Input> = {}) =>
    (control: FieldControl) => (
      <Input
        {...control}
        name={field}
        defaultValue={value(field) ?? ""}
        autoComplete={`off-legal-entity-${field}`}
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
      <input type="hidden" name="intent" value="add" />
      {row("belongsTo", "Belongs to", (control) => (
        <Combobox
          {...control}
          name="belongsTo"
          none="Choose who it belongs to"
          searchPlaceholder="Search accounts"
          options={[
            { value: "internal", label: "Internal" },
            ...accounts.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          defaultValue={value("belongsTo") ?? belongsTo}
          className="w-full"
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
        />
      ))}
      {row(
        "registrationNumber",
        "Registration number (optional)",
        text("registrationNumber"),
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
