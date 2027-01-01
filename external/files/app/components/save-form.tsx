import {
  type FieldErrors,
  useInlineChecks,
} from "@poc/ui/hooks/use-inline-checks";
import {
  type FormEvent,
  type ReactNode,
  useId,
  useMemo,
  useState,
} from "react";

import type { Save } from "../lib/use-save";

export type Values = Record<string, string>;

/** What ties a `FormField` to its check. */
export interface FieldProps {
  name: string;
  id: string;
  error?: string;
}

export type FieldOf<Field extends string> = (name: Field) => FieldProps;

/** Each input's value by name, those of several joined with commas. */
function valuesOf(form: HTMLFormElement): Values {
  const values: Values = {};
  for (const [name, value] of new FormData(form)) {
    values[name] = name in values ? `${values[name]},${value}` : String(value);
  }
  return values;
}

/**
 * The form of a `save`, whose inputs are checked as `useInlineChecks` does before
 * `onSave` is given their values, by name. `beside` says which field a refusal is
 * about, and it shows there. `children` draws the fields, with the `error` that's
 * about none of them, which a `ConfirmDialog` shows by itself.
 */
export function SaveForm<Field extends string, Failure extends string>({
  save,
  label,
  className,
  fields,
  check,
  beside,
  onSave,
  children,
}: {
  save: Save<Failure>;
  label: string;
  className?: string;
  fields: readonly Field[];
  check: (values: Values) => FieldErrors<Field>;
  beside?: (failure: Failure) => Field | undefined;
  onSave: (values: Values) => void;
  children: (form: { field: FieldOf<Field>; error?: string }) => ReactNode;
}) {
  const [sent, setSent] = useState<Values>({});
  const { running, failure, error } = save;
  const place = failure && beside?.(failure);
  // One object for each answer, as a new one shows its errors again.
  const server = useMemo(
    () =>
      place && error
        ? { errors: { [place]: error } as FieldErrors<Field>, values: sent }
        : undefined,
    [place, error, sent],
  );
  const { form, field } = useInlineChecks({
    fields,
    check,
    idPrefix: useId(),
    server,
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    form.onSubmit(event);
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (running) return;
    const values = valuesOf(event.currentTarget);
    setSent(values);
    onSave(values);
  };
  return (
    <form
      {...form}
      // Sent before the page's scripts, a GET would put a title in the address (ADR 0117).
      method="post"
      aria-label={label}
      className={className}
      onSubmit={onSubmit}
    >
      {children({ field, error: place ? undefined : error })}
    </form>
  );
}
