// @vitest-environment node
import { describe, expect, it } from "vitest";

import { workerFields } from "../lib/worker-checks.ts";
import { fieldErrors, workerInput } from "./worker-input.server.ts";

const valid = {
  name: "  Mia Novak ",
  role: " Painter",
  location: "York ",
  status: "On leave",
  country: "GB",
  email: " mia.novak@example.com ",
  startDate: "2024-02-29",
};

const errorsFor = (input: Record<string, unknown>) => {
  const result = workerInput.safeParse(input);
  return result.success ? {} : fieldErrors(result.error, workerFields);
};

describe("a Worker's input", () => {
  it("accepts a valid Worker from a form, trimmed", () => {
    expect(workerInput.parse(valid)).toEqual({
      name: "Mia Novak",
      role: "Painter",
      location: "York",
      status: "On leave",
      country: "GB",
      region: null,
      email: "mia.novak@example.com",
      startDate: "2024-02-29",
      accountId: null,
    });
  });

  it("takes an optional Region of the country, by its code, trimmed", () => {
    expect(workerInput.parse({ ...valid, region: " GB-SCT " }).region).toBe(
      "GB-SCT",
    );
    expect(workerInput.parse({ ...valid, region: "" }).region).toBeNull();
  });

  it("refuses a Region that isn't the country's, saying so with the other fields' errors", () => {
    expect(errorsFor({ ...valid, region: "US-TX", role: "" })).toEqual({
      region: "Choose one of the country’s regions",
      role: "Enter a role",
    });
  });

  it("says nothing of the Region while the country is wrong", () => {
    expect(errorsFor({ ...valid, country: "XX", region: "US-TX" })).toEqual({
      country: "Choose a country",
    });
  });

  it("takes an Account's id, trimmed, and no Account for blank or missing", () => {
    expect(
      workerInput.parse({
        ...valid,
        accountId: " 01KH2DJ200SHCYE5YWRWCEN6CD ",
      }),
    ).toMatchObject({ accountId: "01KH2DJ200SHCYE5YWRWCEN6CD" });
    expect(workerInput.parse({ ...valid, accountId: "" })).toMatchObject({
      accountId: null,
    });
    expect(workerInput.parse(valid)).toMatchObject({ accountId: null });
  });

  it("requires a name, role and location", () => {
    expect(
      errorsFor({ ...valid, name: "  ", role: undefined, location: "" }),
    ).toEqual({
      name: "Enter a name",
      role: "Enter a role",
      location: "Enter a location",
    });
  });

  it("requires a status and country from their lists", () => {
    expect(errorsFor({ ...valid, status: "Retired", country: "XX" })).toEqual({
      status: "Choose a status",
      country: "Choose a country",
    });
    expect(errorsFor({ ...valid, status: undefined, country: "" })).toEqual({
      status: "Choose a status",
      country: "Choose a country",
    });
  });

  it("requires a valid email", () => {
    for (const email of ["", "  ", "mia", "mia@", "@example.com", undefined]) {
      expect(errorsFor({ ...valid, email })).toEqual({
        email: "Enter a valid email",
      });
    }
  });

  it("requires a real date", () => {
    for (const startDate of ["", "2026-02-30", "2025-02-29", "1/2/2024"]) {
      expect(errorsFor({ ...valid, startDate })).toEqual({
        startDate: "Choose a date",
      });
    }
  });

  it("takes an optional Service date: none for blank, and nothing to keep it as it is", () => {
    expect(
      workerInput.parse({ ...valid, serviceDate: " 2021-03-01 " }).serviceDate,
    ).toBe("2021-03-01");
    expect(
      workerInput.parse({ ...valid, serviceDate: "" }).serviceDate,
    ).toBeNull();
    expect(workerInput.parse(valid)).not.toHaveProperty("serviceDate");
  });

  it("requires a Service date, if there is one, to be a real date", () => {
    for (const serviceDate of ["2021-02-30", "soon", "1/3/2021"]) {
      expect(errorsFor({ ...valid, serviceDate })).toEqual({
        serviceDate: "Choose a date, or leave it blank",
      });
    }
  });

  it("takes an optional Leaving date: none for blank, and nothing to keep it as it is", () => {
    expect(
      workerInput.parse({ ...valid, leavingDate: " 2027-03-31 " }).leavingDate,
    ).toBe("2027-03-31");
    expect(
      workerInput.parse({ ...valid, leavingDate: "" }).leavingDate,
    ).toBeNull();
    expect(workerInput.parse(valid)).not.toHaveProperty("leavingDate");
  });

  it("requires a Leaving date, if there is one, to be a real date", () => {
    for (const leavingDate of ["2026-02-30", "soon", "31/3/2027"]) {
      expect(errorsFor({ ...valid, leavingDate })).toEqual({
        leavingDate: "Choose a date, or leave it blank",
      });
    }
  });

  it("leaves whether the Leaving date is before the Start date to the data, which knows which changed", () => {
    expect(
      workerInput.parse({ ...valid, leavingDate: "2024-02-28" }).leavingDate,
    ).toBe("2024-02-28");
  });
});
