// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  checkLegalEntity,
  legalEntityFields,
} from "../lib/legal-entity-checks";
import {
  fieldErrors,
  legalEntityEdit,
  legalEntityInput,
} from "./legal-entity-input.server";

const valid = {
  belongsTo: "internal",
  legalName: "Recipher GmbH",
  country: "DE",
  payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP005",
  operationsTeamId: "01KJ4M8Z2B3W5Q6R7T8V9TM001",
  registrationNumber: "HRB 12345",
};

/** What the server's schema says is wrong with `values`, by field. */
function serverErrors(values: Record<string, string>) {
  const parsed = legalEntityInput.safeParse(values);
  return parsed.success ? {} : fieldErrors(parsed.error, legalEntityFields);
}

describe("legalEntityInput", () => {
  it("trims every value", () => {
    expect(
      legalEntityInput.parse({
        belongsTo: " internal ",
        legalName: "  Recipher GmbH ",
        country: "DE",
        payrollProviderId: " 01KJ4M8Z2B3W5Q6R7T8V9PP005 ",
        operationsTeamId: " 01KJ4M8Z2B3W5Q6R7T8V9TM001 ",
        registrationNumber: " HRB 12345  ",
        region: " DE-BY ",
      }),
    ).toEqual({ ...valid, region: "DE-BY" });
  });

  it("stores a blank or missing Region as none", () => {
    expect(legalEntityInput.parse({ ...valid, region: " " })).toMatchObject({
      region: null,
    });
    expect(legalEntityInput.parse(valid)).toMatchObject({ region: null });
  });

  it("stores a blank or missing registration number as none", () => {
    expect(
      legalEntityInput.parse({ ...valid, registrationNumber: "   " }),
    ).toMatchObject({ registrationNumber: null });
    const { belongsTo, legalName, country, payrollProviderId } = valid;
    const { operationsTeamId } = valid;
    expect(
      legalEntityInput.parse({
        belongsTo,
        legalName,
        country,
        payrollProviderId,
        operationsTeamId,
      }),
    ).toMatchObject({ registrationNumber: null });
  });

  const cases: [string, Record<string, string>, Record<string, string>][] = [
    [
      "no Belongs to",
      { ...valid, belongsTo: " " },
      { belongsTo: "Choose who it belongs to" },
    ],
    [
      "no legal name",
      { ...valid, legalName: "  " },
      { legalName: "Enter a legal name" },
    ],
    [
      "a legal name over 200 characters",
      { ...valid, legalName: "x".repeat(201) },
      { legalName: "Keep the legal name to 200 characters or fewer" },
    ],
    ["no Country", { ...valid, country: "" }, { country: "Choose a country" }],
    [
      "an unknown Country",
      { ...valid, country: "XX" },
      { country: "Choose a country" },
    ],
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
      "a Region that isn't the Country's, and no legal name",
      { ...valid, legalName: "", region: "gb-sct" },
      {
        legalName: "Enter a legal name",
        region: "Choose one of the country’s regions",
      },
    ],
    [
      "no Payroll provider",
      { ...valid, payrollProviderId: " " },
      { payrollProviderId: "Choose a payroll provider" },
    ],
    [
      "no Operations team",
      { ...valid, operationsTeamId: " " },
      { operationsTeamId: "Choose an operations team" },
    ],
    [
      "a registration number over 50 characters",
      { ...valid, registrationNumber: "1".repeat(51) },
      {
        registrationNumber:
          "Keep the registration number to 50 characters or fewer",
      },
    ],
  ];

  it.each(cases)(
    "refuses %s, as the form's checks do",
    (_case, values, errors) => {
      expect(serverErrors(values)).toEqual(errors);
      expect(checkLegalEntity(values)).toEqual(errors);
    },
  );

  it("allows exactly 200 and 50 characters, once trimmed", () => {
    const values = {
      ...valid,
      legalName: ` ${"x".repeat(200)} `,
      registrationNumber: ` ${"1".repeat(50)} `,
    };
    expect(serverErrors(values)).toEqual({});
    expect(checkLegalEntity(values)).toEqual({});
  });
});

describe("legalEntityEdit", () => {
  it("takes no Belongs to, ignoring one if it's sent, and checks the rest as Add does", () => {
    const { legalName, country, payrollProviderId, operationsTeamId } = valid;
    expect(
      legalEntityEdit.parse({
        belongsTo: "01KH2DJ200SHCYE5YWRWCEN6CD",
        legalName: ` ${legalName} `,
        country,
        payrollProviderId,
        operationsTeamId,
        registrationNumber: " ",
      }),
    ).toEqual({
      legalName,
      country,
      payrollProviderId,
      operationsTeamId,
      registrationNumber: null,
      region: null,
    });
    expect(
      legalEntityEdit
        .safeParse({
          legalName,
          country,
          payrollProviderId,
          operationsTeamId,
          region: "FR-ARA",
        })
        .error?.issues.map((issue) => issue.path),
    ).toEqual([["region"]]);
    const parsed = legalEntityEdit.safeParse({ legalName: " ", country });
    expect(
      parsed.success ? {} : fieldErrors(parsed.error, legalEntityFields),
    ).toEqual({
      legalName: "Enter a legal name",
      payrollProviderId: "Choose a payroll provider",
      operationsTeamId: "Choose an operations team",
    });
  });
});
