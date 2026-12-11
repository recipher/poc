// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  checkPayrollProvider,
  payrollProviderFields,
} from "../lib/payroll-providers";
import { fieldErrors } from "./legal-entity-input.server";
import { payrollProviderInput } from "./payroll-provider-input.server";

const valid = {
  payrollProviderName: "Lohnwerk GmbH",
  kind: "external",
  country: "DE",
};

/** What the server's schema says is wrong with `values`, by field. */
function serverErrors(values: Record<string, string>) {
  const parsed = payrollProviderInput.safeParse(values);
  return parsed.success ? {} : fieldErrors(parsed.error, payrollProviderFields);
}

describe("payrollProviderInput", () => {
  it("trims the name, giving it as the name", () => {
    expect(
      payrollProviderInput.parse({
        ...valid,
        payrollProviderName: "  Lohnwerk GmbH ",
      }),
    ).toEqual({
      name: "Lohnwerk GmbH",
      kind: "external",
      country: "DE",
      region: null,
    });
  });

  it("takes an optional Region of the country, by its code, trimmed", () => {
    expect(
      payrollProviderInput.parse({ ...valid, region: " DE-BY " }),
    ).toMatchObject({
      region: "DE-BY",
    });
    expect(payrollProviderInput.parse({ ...valid, region: "" })).toMatchObject({
      region: null,
    });
  });

  const cases: [string, Record<string, string>, Record<string, string>][] = [
    [
      "a Region that isn't the Country's",
      { ...valid, region: "GB-SCT" },
      { region: "Choose one of the country’s regions" },
    ],
    [
      "a Region with no Country",
      { ...valid, country: "", region: "GB-SCT" },
      { country: "Choose a country" },
    ],
    [
      "a Region that isn't the Country's, and no name",
      { ...valid, payrollProviderName: "", region: "de-by" },
      {
        payrollProviderName: "Enter a name",
        region: "Choose one of the country’s regions",
      },
    ],
    [
      "no name",
      { ...valid, payrollProviderName: "  " },
      { payrollProviderName: "Enter a name" },
    ],
    [
      "a name of 101 characters",
      { ...valid, payrollProviderName: "x".repeat(101) },
      { payrollProviderName: "Keep the name to 100 characters or fewer" },
    ],
    [
      "no kind",
      { ...valid, kind: "" },
      { kind: "Choose internal or external" },
    ],
    [
      "another kind",
      { ...valid, kind: "agency" },
      { kind: "Choose internal or external" },
    ],
    [
      "an unknown Country",
      { ...valid, country: "XX" },
      { country: "Choose a country" },
    ],
  ];

  it.each(cases)("refuses %s, as the browser does", (_case, values, errors) => {
    expect(serverErrors(values)).toEqual(errors);
    expect(checkPayrollProvider(values)).toEqual(errors);
  });

  it("takes a name of 100 characters, server and browser alike", () => {
    const values = { ...valid, payrollProviderName: "x".repeat(100) };

    expect(serverErrors(values)).toEqual({});
    expect(checkPayrollProvider(values)).toEqual({});
  });
});
