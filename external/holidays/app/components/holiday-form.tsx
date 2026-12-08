import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import type { ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

/** A field the form submits. */
type Field = "name" | "date" | "observed";

/** What the action returns for a form that didn't validate. */
export type HolidayFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type HolidayFormProps = {
  title: string;
  /** The year the Holiday is in, which its date must be in. */
  year: number;
  /**
   * What the form submits as its `intent`, which names it in a toast: Add's
   * `add`, or none for Edit's, which saves.
   */
  intent?: "add";
  /** The Holiday to edit, whose values fill the form, if not adding. */
  holiday?: {
    name: string;
    date: string;
    observed: string | null;
    added: boolean;
    corrected: boolean;
  };
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: HolidayFormErrors;
  cancelTo: To;
};

/**
 * A Holiday's Name, Date and Observed date, to add one or edit one. The
 * Country and year come from the URL. The server validates; the attributes here are
 * only a courtesy. Editing a Synced Holiday not yet Corrected says, above
 * Save, that a change makes it so.
 */
export function HolidayForm({
  title,
  year,
  intent,
  holiday,
  invalid,
  cancelTo,
}: HolidayFormProps) {
  const saving = useNavigation().state === "submitting";
  const errors = invalid?.errors ?? {};
  const value = (field: Field) =>
    invalid?.values[field] ?? holiday?.[field] ?? "";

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
  const input = (field: Field, props: React.ComponentProps<typeof Input>) => (
    <Input
      id={field}
      name={field}
      defaultValue={value(field)}
      {...(errors[field]
        ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
        : {})}
      {...props}
    />
  );

  return (
    <Form method="post" className="flex max-w-md flex-col gap-4">
      <h2 id="holiday-form-heading" className="text-xl font-semibold">
        {title}
      </h2>
      {intent && <input type="hidden" name="intent" value={intent} />}
      {row(
        "name",
        "Name",
        input("name", { required: true, maxLength: 100, autoComplete: "off" }),
      )}
      {row(
        "date",
        "Date",
        input("date", {
          type: "date",
          required: true,
          min: `${year}-01-01`,
          max: `${year}-12-31`,
        }),
      )}
      {row(
        "observed",
        "Observed date (optional)",
        input("observed", { type: "date" }),
      )}
      {holiday && !holiday.added && !holiday.corrected && (
        <p className="text-sm text-muted-foreground">
          Saving a change makes this Holiday Corrected: Sync will leave it as
          you edit it until you restore it.
        </p>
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
