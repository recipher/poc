import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

/**
 * The server's refusal of a form's fields, and what the form sent, which
 * `useInlineChecks` shows by the fields until they change.
 */
export type InlineRefusal<F extends string> = {
  errors: FieldErrors<F>;
  values: Record<string, string>;
};
