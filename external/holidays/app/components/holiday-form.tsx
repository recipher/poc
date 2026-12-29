import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Input } from "@poc/ui/components/input";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { MultiCombobox } from "@poc/ui/components/multi-combobox";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useMemo, type ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import {
  holidayCheckFor,
  holidayFields,
  maxNameLength,
  maxObservedDays,
  type HolidayField,
} from "../lib/holiday-checks";

type TextField = Exclude<HolidayField, "regions">;

export type HolidayFormErrors = {
  errors: Partial<Record<HolidayField, string>>;
  values: Partial<Record<TextField, string>> & { regions: string[] };
};

type HolidayFormProps = {
  title: string;
  year: number;
  intent?: "add";
  holiday?: {
    name: string;
    date: string;
    observed: string | null;
    regions: readonly string[];
    added?: boolean;
    corrected?: boolean;
  };
  regions: readonly { code: string; name: string }[];
  invalid?: HolidayFormErrors;
  cancelTo: To;
  back?: ReactNode;
};

export function HolidayForm({
  title,
  year,
  intent,
  holiday,
  regions,
  invalid,
  cancelTo,
  back,
}: HolidayFormProps) {
  const saving = useNavigation().state === "submitting";
  const check = useMemo(() => holidayCheckFor(year), [year]);
  // The hook reads the Regions, which the form submits one by one, joined
  // with commas.
  const server = useMemo(
    () =>
      invalid && {
        errors: invalid.errors,
        values: { ...invalid.values, regions: invalid.values.regions.join() },
      },
    [invalid],
  );
  const checks = useInlineChecks({
    fields: holidayFields,
    check,
    idPrefix: "holiday",
    server,
  });
  const value = (field: TextField) =>
    invalid?.values[field] ?? holiday?.[field] ?? "";

  const hints: Record<HolidayField, string> = {
    name: `Up to ${maxNameLength} characters`,
    regions: "None for nationwide",
    date: `A day in ${year}`,
    observed: `If it’s taken on another day, within ${maxObservedDays} days`,
  };
  const row = (
    field: HolidayField,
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
  const input =
    (field: TextField, props: React.ComponentProps<typeof Input>) =>
    (control: FieldControl) => (
      <Input {...control} name={field} defaultValue={value(field)} {...props} />
    );

  return (
    <Form
      method="post"
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <div className="flex items-start gap-1">
        {back}
        <h2
          id="holiday-form-heading"
          className="text-xl leading-9 font-semibold"
        >
          {title}
        </h2>
      </div>
      {intent && <input type="hidden" name="intent" value={intent} />}
      <FormSection title="The holiday">
        {row(
          "name",
          "Name",
          // Not "off", which browsers ignore on a field that looks like
          // personal info: a token they don't know, so they don't offer the
          // Administrator's own name.
          input("name", {
            required: true,
            maxLength: maxNameLength,
            autoComplete: "off-holiday-name",
          }),
        )}
        {regions.length > 0 &&
          row("regions", "Regions", (control) => (
            <MultiCombobox
              {...control}
              name="regions"
              options={regions.map(({ code, name }) => ({
                value: code,
                label: name,
              }))}
              defaultValue={invalid?.values.regions ?? holiday?.regions}
              emptyLabel="Nationwide"
              countLabel={(count) => `${count} Regions`}
              searchPlaceholder="Search regions"
            />
          ))}
      </FormSection>
      <FormSection title="When">
        {row("date", "Date", (control) => (
          <DatePicker
            {...control}
            name="date"
            defaultValue={value("date")}
            required
            min={`${year}-01-01`}
            max={`${year}-12-31`}
            className="w-full"
          />
        ))}
        {row("observed", "Observed date (optional)", (control) => (
          <DatePicker
            {...control}
            name="observed"
            defaultValue={value("observed")}
            className="w-full"
          />
        ))}
      </FormSection>
      {holiday?.added === false && !holiday.corrected && (
        <p className="text-sm text-muted-foreground">
          Saving a change makes this Holiday Corrected: Sync will leave it as
          you edit it until you restore it.
        </p>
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
