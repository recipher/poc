import { data } from "react-router";

/**
 * What `request`'s form submitted: `values`, each field's text as it was
 * typed, the last of a field submitted more than once, without files; and
 * `invalid`, a 400 with each wrong field's error and `values`, for the form
 * to show again. An action that sets a value itself sets it in `values`, so
 * `invalid` answers with it too.
 */
export async function readForm(request: Request) {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  return {
    values,
    invalid: (errors: Partial<Record<string, string>>) =>
      data({ errors, values }, { status: 400 }),
  };
}
