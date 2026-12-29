import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

export type InlineRefusal<F extends string> = {
  errors: FieldErrors<F>;
  values: Record<string, string>;
};
