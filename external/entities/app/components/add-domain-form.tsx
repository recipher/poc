import { ExclamationTriangleIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";
import { Form, useNavigation } from "react-router";

import {
  checkDomain,
  domainFields,
  isPublicDomain,
  toDomain,
  type DomainField,
} from "../lib/payroll-provider-members";
import { noSuggestions } from "./no-suggestions";

/** What the action returns for a domain it didn't list. */
export type DomainFormErrors = {
  errors: Partial<Record<DomainField, string>>;
  values: Record<string, string>;
};

/**
 * The form that lists an email domain on an External payroll provider,
 * posting `intent=add-domain` to the page's action. It warns, as it's typed,
 * of one anyone can get an email at, which may still be added. Key it to
 * start again, empty, once one is.
 */
export function AddDomainForm({ invalid }: { invalid?: DomainFormErrors }) {
  const navigation = useNavigation();
  const adding =
    navigation.state === "submitting" &&
    navigation.formData?.get("intent") === "add-domain";
  const checks = useInlineChecks<DomainField>({
    fields: domainFields,
    check: checkDomain,
    idPrefix: "domain",
    server: invalid,
  });
  const [typed, setTyped] = useState(invalid?.values.domain ?? "");
  const domain = toDomain(typed);

  return (
    <Form
      method="post"
      aria-label="Add an email domain"
      className="flex max-w-md flex-col gap-2"
      {...checks.form}
    >
      <FormField {...checks.field("domain")} label="Add an email domain">
        {(control) => (
          <Input
            {...control}
            name="domain"
            placeholder="example.com"
            defaultValue={typed}
            onInput={(event) => setTyped(event.currentTarget.value)}
            {...noSuggestions}
          />
        )}
      </FormField>
      <div role="status">
        {isPublicDomain(domain) && (
          <p className="flex items-start gap-1.5 text-sm">
            <ExclamationTriangleIcon
              aria-hidden
              className="mt-0.5 size-4 shrink-0"
            />
            Anyone can get an email at {domain}. Add it only if the payroll
            provider has no domain of its own.
          </p>
        )}
      </div>
      <Button
        type="submit"
        name="intent"
        value="add-domain"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={adding}
      >
        <PlusIcon aria-hidden className="size-4" />
        Add domain
      </Button>
    </Form>
  );
}
