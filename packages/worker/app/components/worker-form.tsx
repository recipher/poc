import { Button } from "@poc/ui/components/button";
import { Combobox, type ComboboxOption } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { Input } from "@poc/ui/components/input";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countries, type Country } from "@poc/ui/lib/countries";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { Form, Link, useNavigation, type To } from "react-router";

import { workerStatuses } from "../../db/values.ts";
import type { Worker } from "../data/workers.server";
import {
  checkWorker,
  workerFields,
  type WorkerField as Field,
} from "../lib/worker-checks";

/** What the action returns for a form that didn't validate. */
export type WorkerFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type WorkerFormProps = {
  title: string;
  /** The Worker being edited, or nothing for a new one. */
  worker?: Worker;
  /** The Accounts it may be assigned to, by name. */
  accounts: ComboboxOption[];
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: WorkerFormErrors;
  cancelTo: To;
};

/** A line of help under each field, which an error replaces. */
const hints: Partial<Record<Field, string>> = {
  name: "As it appears on their contract",
  email: "The email they sign in with",
  location: "Town or city",
  role: "e.g. Site engineer",
  accountId: "Optional: who they work for",
  startDate: "Their first working day",
};

/**
 * A Worker's every field, to add or edit one, in two sections. The browser
 * checks each field as the User leaves it; the server is the authority, and
 * its errors show the same way.
 */
export function WorkerForm({
  title,
  worker,
  accounts,
  invalid,
  cancelTo,
}: WorkerFormProps) {
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks({
    fields: workerFields,
    check: checkWorker,
    idPrefix: "worker",
    server: invalid,
  });
  const value = (field: Field) =>
    invalid ? invalid.values[field] : worker?.[field];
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
        autoComplete={`off-worker-${field}`}
        required
        {...props}
      />
    );
  const row = (
    field: Field,
    label: string,
    control: (control: FieldControl) => React.ReactNode,
  ) => (
    <FormField
      {...checks.field(field)}
      label={label}
      hint={hints[field]}
      children={control}
    />
  );

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      <Section title="Who they are">
        {row("name", "Name", text("name"))}
        {row("email", "Email", text("email", { type: "email" }))}
        {row("country", "Country", (control) => (
          <CountrySelect
            {...control}
            name="country"
            defaultValue={oneOf(countries, "country") as Country | undefined}
            required
            className="w-full"
          />
        ))}
        {row("location", "Location", text("location"))}
      </Section>
      <Section title="Their work">
        {row("role", "Role", text("role"))}
        {row("status", "Status", (control) => (
          <Select
            name="status"
            defaultValue={oneOf(workerStatuses, "status")}
            required
          >
            <SelectTrigger {...control} className="w-full">
              <SelectValue placeholder="Choose a status" />
            </SelectTrigger>
            <SelectContent>
              {workerStatuses.map((status) => (
                <SelectItem key={status} value={status}>
                  {status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
        {row("accountId", "Account", (control) => (
          <Combobox
            {...control}
            name="accountId"
            options={accounts}
            none="No account"
            searchPlaceholder="Search accounts"
            defaultValue={value("accountId") ?? undefined}
            className="w-full"
          />
        ))}
        {row("startDate", "Start date", text("startDate", { type: "date" }))}
      </Section>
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

/** A titled group of fields, two to a row on wider screens. */
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium text-muted-foreground">
        {title}
      </legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        {children}
      </div>
    </fieldset>
  );
}
