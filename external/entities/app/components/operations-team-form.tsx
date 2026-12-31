import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { FormField } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { Input } from "@poc/ui/components/input";
import { regionField } from "@poc/ui/components/region-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { isCountry, type Country } from "@poc/ui/lib/countries";
import { regionNoun, regionsOf } from "@poc/ui/lib/regions";
import { useState, type ComponentProps } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import {
  checkOperationsTeam,
  checkOperationsTeamEdit,
  legalEntityCount,
  operationsTeamFields,
  operationsTeamMessages,
  teamKindNames,
  teamKinds,
  type OperationsTeam,
  type OperationsTeamField as Field,
} from "../lib/operations-teams";
import { noSuggestions } from "./no-suggestions";

export type OperationsTeamFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type OperationsTeamFormProps = {
  title: string;
  operationsTeam?: OperationsTeam;
  legalEntities?: number;
  initial?: { country?: Country };
  invalid?: OperationsTeamFormErrors;
  cancelTo: To;
};

function RegionPicker({
  country,
  defaultValue,
  ...props
}: {
  name: string;
  country: Country | undefined;
  defaultValue?: string | null;
  className?: string;
  onValueChange: (value: string) => void;
} & Pick<
  ComponentProps<typeof Combobox>,
  "id" | "aria-label" | "aria-invalid" | "aria-describedby"
>) {
  const regions = country ? regionsOf(country) : [];
  // "Region" is a glossary term; what a Country calls its own isn't.
  const noun = regionNoun(country);
  return (
    <Combobox
      // A new country remounts it, so it starts with none.
      key={country}
      {...props}
      options={regions.map(({ code, name }) => ({ value: code, label: name }))}
      none={`No ${noun === "Region" ? noun : noun.toLowerCase()}`}
      searchPlaceholder="Search by name"
      defaultValue={defaultValue ?? ""}
      disabled={regions.length === 0}
    />
  );
}

export function OperationsTeamForm({
  title,
  operationsTeam,
  legalEntities = 0,
  initial,
  invalid,
  cancelTo,
}: OperationsTeamFormProps) {
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks<Field>({
    fields: operationsTeamFields,
    check: operationsTeam ? checkOperationsTeamEdit : checkOperationsTeam,
    idPrefix: "operations-team",
    server: invalid,
  });
  const values = invalid?.values;
  const name = values ? values.operationsTeamName : operationsTeam?.name;
  const country = values
    ? values.country
    : (operationsTeam?.country ?? initial?.country);
  const [chosenCountry, setChosenCountry] = useState(() =>
    country && isCountry(country) ? country : undefined,
  );
  const region = regionField(chosenCountry);
  const regionValue = values ? values.region : operationsTeam?.region;
  const [chosenRegion, setChosenRegion] = useState(regionValue ?? "");
  const moved =
    operationsTeam !== undefined &&
    (chosenCountry !== operationsTeam.country ||
      (chosenRegion || null) !== operationsTeam.region);

  return (
    <Form
      method="post"
      aria-label={title}
      className="flex max-w-2xl flex-col gap-6"
      {...checks.form}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {!operationsTeam && <input type="hidden" name="intent" value="add" />}
      <FormSection title="The Operations team">
        <FormField
          {...checks.field("operationsTeamName")}
          label="Name"
          hint="Unique across every team"
        >
          {(control) => (
            <Input
              {...control}
              name="operationsTeamName"
              defaultValue={name ?? ""}
              required
              {...noSuggestions}
            />
          )}
        </FormField>
        {operationsTeam ? (
          <FormField
            {...checks.field("kind")}
            label="Team kind"
            hint={operationsTeamMessages.fixedKind}
          >
            {/* Not submitted: it never changes. */}
            {(control) => (
              <Input
                {...control}
                value={teamKindNames[operationsTeam.kind]}
                readOnly
              />
            )}
          </FormField>
        ) : (
          <FormField
            {...checks.field("kind")}
            label="Team kind"
            hint="It never changes once the team is added"
          >
            {(control) => (
              <Select name="kind" defaultValue={values?.kind || undefined}>
                <SelectTrigger {...control} className="w-full">
                  <SelectValue placeholder="Choose a Team kind" />
                </SelectTrigger>
                <SelectContent>
                  {teamKinds.map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {teamKindNames[kind]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        )}
        <FormField {...checks.field("country")} label="Country">
          {(control) => (
            <CountrySelect
              {...control}
              name="country"
              defaultValue={country && isCountry(country) ? country : undefined}
              required
              className="w-full"
              onValueChange={(chosen) => {
                setChosenCountry(chosen);
                setChosenRegion("");
              }}
            />
          )}
        </FormField>
        <FormField {...checks.field("region")} {...region}>
          {(control) => (
            <RegionPicker
              {...control}
              name="region"
              country={chosenCountry}
              defaultValue={regionValue}
              className="w-full"
              onValueChange={setChosenRegion}
            />
          )}
        </FormField>
        {moved && legalEntities > 0 && (
          <Alert role="status">
            <ExclamationTriangleIcon aria-hidden className="size-4" />
            <AlertTitle>
              {operationsTeam.name} operates {legalEntityCount(legalEntities)},
              whose Schedules follow its Country and Region.
            </AlertTitle>
          </Alert>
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
  );
}
