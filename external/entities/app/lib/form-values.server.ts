import { data } from "react-router";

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
