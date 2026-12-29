// @vitest-environment node
import { describe, expect, it } from "vitest";

import { readForm } from "./form-values.server";

/** `fields` submitted as a form, posted to its server action. */
function submitted(fields: [string, string | File][]) {
  const body = new FormData();
  for (const [field, value] of fields) body.append(field, value);
  return new Request("https://entities.example/teams/new", {
    method: "POST",
    body,
  });
}

describe("readForm", () => {
  it("gives each field's text as it was typed", async () => {
    const { values } = await readForm(
      submitted([
        ["name", " UK Payroll Team "],
        ["region", ""],
      ]),
    );

    expect(values).toEqual({ name: " UK Payroll Team ", region: "" });
  });

  it("keeps the last value of a field submitted more than once", async () => {
    const { values } = await readForm(
      submitted([
        ["country", "GB"],
        ["country", "IE"],
      ]),
    );

    expect(values).toEqual({ country: "IE" });
  });

  it("leaves out a file", async () => {
    const { values } = await readForm(
      submitted([
        ["name", "UK Payroll Team"],
        ["logo", new File(["x"], "logo.png")],
      ]),
    );

    expect(values).toEqual({ name: "UK Payroll Team" });
  });

  it("answers 400 with the errors and what was typed", async () => {
    const { invalid } = await readForm(submitted([["name", ""]]));

    const answer = invalid({ name: "Enter a name" });

    expect(answer.init?.status).toBe(400);
    expect(answer.data).toEqual({
      errors: { name: "Enter a name" },
      values: { name: "" },
    });
  });

  it("answers with a value the action set after reading the form", async () => {
    const { values, invalid } = await readForm(submitted([["kind", "x"]]));
    values.kind = "regular";

    expect(invalid({}).data.values).toEqual({ kind: "regular" });
  });
});
