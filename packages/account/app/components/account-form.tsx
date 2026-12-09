import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import { Input } from "@poc/ui/components/input";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countries, type Country } from "@poc/ui/lib/countries";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import {
  OwnerChangeDialog,
  ownerChangeField,
  ownerEmailChanged,
  type OwnerChange,
} from "@poc/ui/components/owner-change-dialog";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import { accountStatuses, plans } from "../../db/values.ts";
import type { Account } from "../data/accounts.server";
import {
  accountFields,
  checkAccount,
  type AccountField as Field,
} from "../lib/account-checks";

/** What the action returns for a form that didn't validate. */
export type AccountFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type AccountFormProps = {
  title: string;
  /** The Account being edited, or nothing for a new one. */
  account?: Account;
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: AccountFormErrors;
  /**
   * Whether the User may change the Owner (`can_change_owner`). If not, the
   * Owner field is read-only, and still submitted, unchanged.
   */
  ownerEditable?: boolean;
  /**
   * Whether saving a changed Owner email asks New Owner or Same person
   * first (ADR 0042), sending the choice in `ownerChangeField`.
   */
  asksOwnerChange?: boolean;
  cancelTo: To;
};

/** A line of help under each field, which an error replaces. */
const hints: Partial<Record<Field, string>> = {
  name: "The business's name",
  ownerEmail: "The email of the User it belongs to",
  customerSince: "When they became a customer",
  seats: "A whole number, 0 or more",
};

/**
 * An Account's every field, to add or edit one, in two sections. The browser
 * checks each field as the User leaves it; the server is the authority, and
 * its errors show the same way.
 */
export function AccountForm({
  title,
  account,
  invalid,
  ownerEditable = true,
  asksOwnerChange = false,
  cancelTo,
}: AccountFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const choiceRef = useRef<HTMLInputElement>(null);
  // The Owner email as it is and as typed, while the dialog asks.
  const [asking, setAsking] = useState<{ old: string; new: string }>();
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks({
    fields: accountFields,
    check: checkAccount,
    idPrefix: "account",
    server: invalid,
  });
  const value = (field: Field) =>
    invalid ? invalid.values[field] : account?.[field]?.toString();
  const oneOf = <T extends string>(list: readonly T[], field: Field) =>
    list.find((item) => item === value(field));

  /**
   * A text input. Its id and `autoComplete` don't look like personal info,
   * so browsers don't offer the User's own details for someone else's.
   */
  const text =
    (field: Field, props: React.ComponentProps<typeof Input> = {}) =>
    (control: FieldControl) => (
      <Input
        {...control}
        name={field}
        defaultValue={value(field) ?? ""}
        autoComplete={`off-account-${field}`}
        required
        {...props}
      />
    );
  const choice =
    (field: Field, list: readonly string[], placeholder: string) =>
    (control: FieldControl) => (
      <Select name={field} defaultValue={oneOf(list, field)} required>
        <SelectTrigger {...control} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {list.map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
   * Checks the form, then, if the Owner email changed and no Owner change
   * has been chosen, asks for one instead of saving.
   */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    checks.form.onSubmit(event);
    if (event.defaultPrevented || !asksOwnerChange || !account) return;
    if (choiceRef.current?.value) return;
    const typed = String(
      new FormData(event.currentTarget).get("ownerEmail") ?? "",
    );
    if (!ownerEmailChanged(account.ownerEmail, typed)) return;
    event.preventDefault();
    setAsking({ old: account.ownerEmail, new: typed.trim() });
  };
  /** Saves with the chosen Owner change. */
  const choose = (change: OwnerChange) => {
    setAsking(undefined);
    choiceRef.current!.value = change;
    formRef.current?.requestSubmit();
    // Asks again if the User changes the email after this save.
    choiceRef.current!.value = "";
  };

  return (
    <>
      <Form
        ref={formRef}
        method="post"
        className="flex max-w-2xl flex-col gap-6"
        {...checks.form}
        onSubmit={onSubmit}
      >
        {asksOwnerChange && (
          <input
            ref={choiceRef}
            type="hidden"
            name={ownerChangeField}
            defaultValue=""
          />
        )}

        <h2 className="text-xl font-semibold">{title}</h2>
        <FormSection title="The business">
          {row("name", "Name", text("name"))}
          {ownerEditable
            ? row(
                "ownerEmail",
                "Owner email",
                text("ownerEmail", { type: "email" }),
              )
            : row(
                "ownerEmail",
                "Owner email",
                text("ownerEmail", { type: "email", readOnly: true }),
                "Only an Administrator can change the Owner",
              )}
          {row("country", "Country", (control) => (
            <CountrySelect
              {...control}
              name="country"
              defaultValue={oneOf(countries, "country") as Country | undefined}
              required
              className="w-full"
            />
          ))}
          {row(
            "customerSince",
            "Customer since",
            text("customerSince", { type: "date" }),
          )}
        </FormSection>
        <FormSection title="Their plan">
          {row("plan", "Plan", choice("plan", plans, "Choose a plan"))}
          {row(
            "status",
            "Status",
            choice("status", accountStatuses, "Choose a status"),
          )}
          {row(
            "seats",
            "Seats",
            text("seats", {
              type: "number",
              min: 0,
              step: 1,
              inputMode: "numeric",
            }),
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
      {/* Outside the form, so its events don't reach the form's checks. */}
      <OwnerChangeDialog
        emails={asking}
        onChoose={choose}
        onCancel={() => setAsking(undefined)}
      />
    </>
  );
}
