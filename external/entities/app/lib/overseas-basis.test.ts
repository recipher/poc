import { describe, expect, it } from "vitest";

import { overseasBasisInput } from "../data/overseas-basis-input.server";
import {
  checkOverseasBasis,
  isInForce,
  overseasBasisMessages as messages,
} from "./overseas-basis";
import { todayInUk } from "./uk-days";

const today = "2026-12-28";
const idta = {
  kind: "idta",
  reference: "DPA-14",
  note: "",
  country: "IE",
  reviewDate: "2027-12-28",
};

describe("an Overseas basis", () => {
  it("is in force to the end of its review date in the UK, summer time included", () => {
    const at = (time: string) =>
      isInForce({ reviewDate: "2027-07-01" }, todayInUk(new Date(time)));
    expect(at("2027-07-01T22:59:59Z")).toBe(true);
    expect(at("2027-07-01T23:00:00Z")).toBe(false);
  });

  it.each([
    ["an agreement with its reference", idta, {}],
    ["adequacy without one", { ...idta, kind: "adequacy", reference: "" }, {}],
    [
      "an agreement without one",
      { ...idta, reference: " " },
      { reference: messages.reference },
    ],
    [
      "other without a note",
      { ...idta, kind: "other" },
      { note: messages.note },
    ],
    ["other with one", { ...idta, kind: "other", note: "Derogation" }, {}],
    ["no kind", { ...idta, kind: "" }, { kind: messages.kind }],
    [
      "no review date",
      { ...idta, reviewDate: "" },
      { reviewDate: messages.reviewDate },
    ],
  ])("is checked alike by the form and the server: %s", (_, values, errors) => {
    expect(checkOverseasBasis(values, today)).toEqual(errors);
    const parsed = overseasBasisInput.safeParse(values);
    expect(
      Object.fromEntries(
        (parsed.error?.issues ?? []).map(({ path, message }) => [
          path[0],
          message,
        ]),
      ),
    ).toEqual(errors);
  });

  it("is refused by the form over 12 months ahead", () => {
    expect(
      checkOverseasBasis({ ...idta, reviewDate: "2027-12-29" }, today),
    ).toEqual({ reviewDate: messages.reviewDateRange });
  });
});
