import { Button } from "@poc/ui/components/button";
import { CountrySelect } from "@poc/ui/components/country-select";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countries, type Country } from "@poc/ui/lib/countries";
import type { ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import { accountStatuses, plans } from "../../db/values.ts";
import type { Account } from "../data/accounts.server";

type Field = Exclude<keyof Account, "id">;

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
  cancelTo: To;
};

/**
 * An Account's every field, to add or edit one. The server validates; the
 * attributes here are only a courtesy.
 */
export function AccountForm({
  title,
  account,
  invalid,
  cancelTo,
}: AccountFormProps) {
  const saving = useNavigation().state === "submitting";
  const errors = invalid?.errors ?? {};
  const value = (field: Field) =>
    invalid ? invalid.values[field] : account?.[field]?.toString();
  const oneOf = <T extends string>(list: readonly T[], field: Field) =>
    list.find((item) => item === value(field));

  /** Labels a field and shows its error, which describes it. */
  const row = (field: Field, label: string, control: ReactNode) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={field}>{label}</Label>
      {control}
      {errors[field] && (
        <p id={`${field}-error`} className="text-sm text-destructive">
          {errors[field]}
        </p>
      )}
    </div>
  );
  const described = (field: Field) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
      : {};
  const text = (field: Field, props: React.ComponentProps<typeof Input>) => (
    <Input
      id={field}
      name={field}
      defaultValue={value(field) ?? ""}
      required
      {...described(field)}
      {...props}
    />
  );
  const choice = (
    field: Field,
    list: readonly string[],
    placeholder: string,
  ) => (
    <Select name={field} defaultValue={oneOf(list, field)} required>
      <SelectTrigger id={field} className="w-full" {...described(field)}>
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

  return (
    <Form method="post" className="flex max-w-md flex-col gap-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {row("name", "Name", text("name", { autoComplete: "off" }))}
      {row(
        "ownerEmail",
        "Owner email",
        text("ownerEmail", { type: "email", autoComplete: "off" }),
      )}
      {row("plan", "Plan", choice("plan", plans, "Choose a plan"))}
      {row(
        "status",
        "Status",
        choice("status", accountStatuses, "Choose a status"),
      )}
      {row(
        "country",
        "Country",
        <CountrySelect
          id="country"
          name="country"
          defaultValue={oneOf(countries, "country") as Country | undefined}
          required
          className="w-full"
          {...described("country")}
        />,
      )}
      {row(
        "customerSince",
        "Customer since",
        text("customerSince", { type: "date" }),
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
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          Save
        </Button>
        <Button variant="outline" asChild>
          <Link to={cancelTo}>Cancel</Link>
        </Button>
      </div>
    </Form>
  );
}
