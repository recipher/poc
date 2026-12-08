import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { MultiCombobox } from "@poc/ui/components/multi-combobox";
import type { ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

/** A text field the form submits. */
type TextField = "name" | "date" | "observed";

/** A field the form submits. */
type Field = TextField | "regions";

/** What the action returns for a form that didn't validate. */
export type HolidayFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Partial<Record<TextField, string>> & { regions: string[] };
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
  /**
   * The Holiday to edit, whose values fill the form, or what Add starts
   * with. A Holiday edited has its `added` and `corrected`.
   */
  holiday?: {
    name: string;
    date: string;
    observed: string | null;
    regions: readonly string[];
    added?: boolean;
    corrected?: boolean;
  };
  /**
   * The Country's Regions, by name, to choose the Holiday's from: none for
   * a Country whose Regions Sync doesn't know, which has no Regions field.
   */
  regions: readonly { code: string; name: string }[];
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: HolidayFormErrors;
  cancelTo: To;
};

/**
 * A Holiday's Name, Date, Observed date and Regions (none for nationwide),
 * to add one or edit one. The Country and year come from the URL. The
 * server validates; the attributes here are only a courtesy. Editing a
 * Synced Holiday not yet Corrected says, above Save, that a change makes
 * it so.
 */
export function HolidayForm({
  title,
  year,
  intent,
  holiday,
  regions,
  invalid,
  cancelTo,
}: HolidayFormProps) {
  const saving = useNavigation().state === "submitting";
  const errors = invalid?.errors ?? {};
  const value = (field: TextField) =>
    invalid?.values[field] ?? holiday?.[field] ?? "";
  /** Describes a field by its error, if it has one. */
  const invalidProps = (field: Field) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
      : {};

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
  const input = (
    field: TextField,
    props: React.ComponentProps<typeof Input>,
  ) => (
    <Input
      id={field}
      name={field}
      defaultValue={value(field)}
      {...invalidProps(field)}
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
      {regions.length > 0 &&
        row(
          "regions",
          "Regions",
          <MultiCombobox
            id="regions"
            name="regions"
            options={regions.map(({ code, name }) => ({
              value: code,
              label: name,
            }))}
            defaultValue={invalid?.values.regions ?? holiday?.regions}
            emptyLabel="Nationwide"
            countLabel={(count) => `${count} Regions`}
            searchPlaceholder="Search regions"
            {...invalidProps("regions")}
          />,
        )}
      {holiday?.added === false && !holiday.corrected && (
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
