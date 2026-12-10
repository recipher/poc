import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { isCountry } from "@poc/ui/lib/countries";
import type { ReactNode } from "react";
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

/** What the action returns for a form that didn't validate. */
export type LegalEntityFormErrors = {
  errors: Partial<Record<Field, string>>;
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

/**
 * A Legal Entity's fields, to add or edit one: whom it belongs to, chosen
 * from Internal and the open Accounts to add one, and read-only to edit
 * one, as it never moves; its legal name, Country and registration number.
 * The browser checks each field as the Administrator leaves it; the server
 * is the authority, and its errors show the same way.
 */
export function LegalEntityForm({
  title,
  legalEntity,
  accounts = [],
  belongsTo,
  invalid,
  cancelTo,
}: LegalEntityFormProps) {
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks({
    fields: legalEntityFields,
    check: legalEntity ? checkEdit : checkLegalEntity,
    idPrefix: "legal-entity",
    server: invalid,
  });
  const value = (field: Field) =>
    invalid
      ? invalid.values[field]
      : field === "belongsTo"
        ? undefined
        : (legalEntity?.[field] ?? undefined);
  const country = value("country");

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
   * A text input that offers no suggestions, as the Administrator's own
   * details aren't a Legal Entity's. Edge's "Saved info" ignores tokens it
   * doesn't know, and guesses from the name, id and label, so it's told
   * `off` plainly, with `aria-autocomplete`; the `data-*` attributes turn
   * away 1Password, LastPass, Bitwarden and Dashlane. The `name` stays the
   * field's, as the server reads it.
   */
  const text =
    (field: Field, props: React.ComponentProps<typeof Input> = {}) =>
    (control: FieldControl) => (
      <Input
        {...control}
        name={field}
        defaultValue={value(field) ?? ""}
        autoComplete="off"
        aria-autocomplete="none"
        data-1p-ignore
        data-lpignore="true"
        data-bwignore
        data-form-type="other"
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
                ...accounts.map(({ id, name }) => ({ value: id, label: name })),
              ]}
              defaultValue={value("belongsTo") ?? belongsTo}
              className="w-full"
            />
          ))}
      {!legalEntity && <input type="hidden" name="intent" value="add" />}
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
