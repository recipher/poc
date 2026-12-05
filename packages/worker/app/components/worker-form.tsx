import { Button } from "@poc/ui/components/button";
import { Combobox, type ComboboxOption } from "@poc/ui/components/combobox";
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

import { workerStatuses } from "../../db/values.ts";
import type { WorkerInput } from "../data/worker-input.server";
import type { Worker } from "../data/workers.server";

/** A field the form submits: every one but the id and Archived. */
type Field = keyof WorkerInput;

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

/**
 * A Worker's every field, to add or edit one. The server validates; the
 * attributes here are only a courtesy.
 */
export function WorkerForm({
  title,
  worker,
  accounts,
  invalid,
  cancelTo,
}: WorkerFormProps) {
  const saving = useNavigation().state === "submitting";
  const errors = invalid?.errors ?? {};
  const value = (field: Field) =>
    invalid ? invalid.values[field] : worker?.[field];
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

  return (
    <Form method="post" className="flex max-w-md flex-col gap-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {row("name", "Name", text("name", { autoComplete: "off" }))}
      {row("role", "Role", text("role", { autoComplete: "off" }))}
      {row(
        "accountId",
        "Account",
        <Combobox
          id="accountId"
          name="accountId"
          options={accounts}
          none="No account"
          searchPlaceholder="Search accounts"
          defaultValue={value("accountId") ?? undefined}
          className="w-full"
          {...described("accountId")}
        />,
      )}
      {row("location", "Location", text("location", { autoComplete: "off" }))}
      {row(
        "status",
        "Status",
        <Select
          name="status"
          defaultValue={oneOf(workerStatuses, "status")}
          required
        >
          <SelectTrigger
            id="status"
            className="w-full"
            {...described("status")}
          >
            <SelectValue placeholder="Choose a status" />
          </SelectTrigger>
          <SelectContent>
            {workerStatuses.map((status) => (
              <SelectItem key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>,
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
        "email",
        "Email",
        text("email", { type: "email", autoComplete: "off" }),
      )}
      {row("startDate", "Start date", text("startDate", { type: "date" }))}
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
