// @vitest-environment node
import { describe, expect, it } from "vitest";

import { accountFields } from "../lib/account-checks.ts";
import { accountInput, fieldErrors } from "./account-input.server.ts";

const valid = {
  name: "  Juniper Builds ",
  ownerEmail: " ada@x.test ",
  plan: "Team",
  status: "Trial",
  country: "IE",
  customerSince: "2024-02-29",
  seats: "5",
};

const errorsFor = (input: Record<string, unknown>) => {
  const result = accountInput.safeParse(input);
  return result.success ? {} : fieldErrors(result.error, accountFields);
};

describe("an Account's input", () => {
  it("accepts a valid Account from a form, trimmed, with seats as a number", () => {
    expect(accountInput.parse(valid)).toEqual({
      name: "Juniper Builds",
      ownerEmail: "ada@x.test",
      plan: "Team",
      status: "Trial",
      country: "IE",
      customerSince: "2024-02-29",
      seats: 5,
    });
    expect(accountInput.parse({ ...valid, seats: "0" }).seats).toBe(0);
  });

  it("requires a name and an Owner email", () => {
    expect(errorsFor({ ...valid, name: "  ", ownerEmail: undefined })).toEqual({
      name: "Enter a name",
      ownerEmail: "Enter the owner's email",
    });
    expect(errorsFor({ ...valid, ownerEmail: "  " })).toEqual({
      ownerEmail: "Enter the owner's email",
    });
  });

  it("refuses an Owner email that doesn't look like one", () => {
    for (const ownerEmail of [
      "Ada Byrne",
      "ada@",
      "@x.test",
      "ada byrne@x.test",
    ]) {
      expect(errorsFor({ ...valid, ownerEmail })).toEqual({
        ownerEmail: "Enter a valid email",
      });
    }
  });

  it("requires a plan, status and country from their lists", () => {
    expect(
      errorsFor({ ...valid, plan: "Gold", status: "", country: "XX" }),
    ).toEqual({
      plan: "Choose a plan",
      status: "Choose a status",
      country: "Choose a country",
    });
  });

  it("requires a real date", () => {
    for (const customerSince of ["", "2026-02-30", "2025-02-29", "1/2/2024"]) {
      expect(errorsFor({ ...valid, customerSince })).toEqual({
        customerSince: "Enter a real date",
      });
    }
  });

  it("requires seats to be a whole number of 0 or more", () => {
    for (const seats of ["", "-1", "1.5", "ten", undefined]) {
      expect(errorsFor({ ...valid, seats })).toEqual({
        seats: "Enter a whole number of 0 or more",
      });
    }
    expect(errorsFor({ ...valid, seats: "3000000000" })).toEqual({
      seats: "Enter a smaller number",
    });
  });
});
