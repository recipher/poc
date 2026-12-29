import { describe, expect, it } from "vitest";

import { policyName } from "./policies.ts";
import { atStart, inText, possessive } from "./place-names.ts";

describe("a place's name in a sentence", () => {
  it.each([
    ["United States", "the United States", "the United States’"],
    ["Netherlands", "the Netherlands", "the Netherlands’"],
    ["United Kingdom", "the United Kingdom", "the United Kingdom’s"],
    [
      "Dominican Republic",
      "the Dominican Republic",
      "the Dominican Republic’s",
    ],
    [
      "Northwest Territories",
      "the Northwest Territories",
      "the Northwest Territories’",
    ],
    ["California", "California", "California’s"],
    ["Texas", "Texas", "Texas’"],
    ["Default", "Default", "Default’s"],
    [
      "Northern Territory Builders",
      "Northern Territory Builders",
      "Northern Territory Builders’",
    ],
  ])("%s", (name, said, whose) => {
    expect(inText(name)).toBe(said);
    expect(possessive(name)).toBe(whose);
  });

  it("starts a sentence with a capital", () => {
    expect(atStart(possessive("United States"))).toBe("The United States’");
  });

  it("is in the name of an Account's Policy there", () => {
    const at = { accountId: "one", region: null };
    expect(policyName({ ...at, country: "US" }, "Fairway Lettings")).toBe(
      "Fairway Lettings in the United States",
    );
    expect(policyName({ ...at, country: "BR" }, "Fairway Lettings")).toBe(
      "Fairway Lettings in Brazil",
    );
  });
});
