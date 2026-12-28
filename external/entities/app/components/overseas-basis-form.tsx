import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Textarea } from "@poc/ui/components/textarea";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";
import { Form, useNavigation } from "react-router";

import {
  checkOverseasBasis,
  isOverseasBasisKind,
  latestReviewDate,
  overseasBasisFields,
  overseasBasisKindNames,
  overseasBasisKinds,
  type OverseasBasis,
  type OverseasBasisField as Field,
} from "../lib/overseas-basis";
import type { PayrollProvider } from "../lib/payroll-providers";
import { noSuggestions } from "./no-suggestions";

/** What the action returns for an Overseas basis it didn't record. */
export type OverseasBasisFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

/**
 * The form that records a Payroll provider's Overseas basis (ADR 0118), or
 * changes `overseasBasis`, filled in with it. It submits
 * `intent=record-basis`, the Country it's shown for, so a basis isn't kept
 * for one chosen since, and the provider's name, for the toast. The browser
 * checks each field as it's left; the server is the authority.
 */
export function OverseasBasisForm({
  payrollProvider: { name, country },
  overseasBasis,
  today,
  invalid,
}: {
  payrollProvider: Pick<PayrollProvider, "name" | "country">;
  overseasBasis: OverseasBasis | null;
  /** The day it is in the UK, from which a review date may be chosen. */
  today: string;
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: OverseasBasisFormErrors;
}) {
  const navigation = useNavigation();
  const saving =
    navigation.state === "submitting" &&
    navigation.formData?.get("intent") === "record-basis";
  const checks = useInlineChecks<Field>({
    fields: overseasBasisFields,
    check: (values) => checkOverseasBasis(values, today),
    idPrefix: "overseas-basis",
    server: invalid,
  });
  const initial = (field: Field) =>
    (invalid ? invalid.values[field] : overseasBasis?.[field]) ?? "";
  /** The kind chosen so far, which says what else is needed. */
  const [kind, setKind] = useState(() => initial("kind"));

  return (
    <Form
      method="post"
      aria-label="Overseas basis"
      className="flex max-w-xl flex-col gap-4"
      {...checks.form}
    >
      <input type="hidden" name="country" value={country} />
      <input type="hidden" name="payrollProviderName" value={name} />
      <FormField {...checks.field("kind")} label="Legal ground">
        {(control) => (
          <Select
            name="kind"
            defaultValue={isOverseasBasisKind(kind) ? kind : undefined}
            onValueChange={setKind}
          >
            <SelectTrigger {...control} className="w-full">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {overseasBasisKinds.map((each) => (
                <SelectItem key={each} value={each}>
                  {overseasBasisKindNames[each]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField
        {...checks.field("reference")}
        label={kind === "adequacy" ? "Reference (optional)" : "Reference"}
        hint="Where the agreement and risk assessment are kept"
      >
        {(control) => (
          <Input
            {...control}
            name="reference"
            defaultValue={initial("reference")}
            {...noSuggestions}
          />
        )}
      </FormField>
      <FormField
        {...checks.field("note")}
        label={kind === "other" ? "Note" : "Note (optional)"}
        hint={kind === "other" ? "Say what the ground is" : undefined}
      >
        {(control) => (
          <Textarea {...control} name="note" defaultValue={initial("note")} />
        )}
      </FormField>
      <FormField
        {...checks.field("reviewDate")}
        label="Review date"
        hint="The last day it’s in force, at most 12 months ahead"
      >
        {(control) => (
          <DatePicker
            {...control}
            name="reviewDate"
            defaultValue={initial("reviewDate")}
            min={today}
            max={latestReviewDate(today)}
            required
            className="w-full"
          />
        )}
      </FormField>
      <Button
        type="submit"
        name="intent"
        value="record-basis"
        className="self-start"
        disabled={saving}
      >
        {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
      </Button>
    </Form>
  );
}
