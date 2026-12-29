// @vitest-environment node
import { describe, expect, it } from "vitest";

import { countryTemplates, regionTemplates } from "./index.ts";
import { templateCode } from "./template.ts";

// The first thing a template graded `workaround` can't hold is why it's graded
// so: its page and the Country report give that line as the reason.

const workarounds = [...countryTemplates, ...regionTemplates].filter(
  ({ grade }) => grade === "workaround",
);

/** What's worth knowing of a template, but is no reason for a workaround. */
const noReason = {
  "a source that couldn't be read":
    /(couldn’t|could not) be (opened|read)|refused us|(wasn’t|weren’t) read/,
  "a city's or county's own law": /\b(cit(y|ies)|County)\b/,
  "a smaller employer's lower figure": /^(An|A small) (employer|business)\b/,
  "what every province's replaces": /^This replaces all/,
  "leave that isn't here": /(wasn’t checked|aren’t in this Policy)/,
};

describe("a template that needs a workaround", () => {
  it("is one of the 28 Countries' or 76 Regions'", () => {
    expect(workarounds.filter(({ region }) => !region)).toHaveLength(28);
    expect(workarounds.filter(({ region }) => region)).toHaveLength(76);
  });

  it.each(workarounds.map((one) => [templateCode(one), one] as const))(
    "%s: says why first",
    (_, { cannotHold }) => {
      const [reason] = cannotHold;
      expect(reason).toBeTruthy();
      for (const [what, pattern] of Object.entries(noReason)) {
        expect(reason, `not ${what}`).not.toMatch(pattern);
      }
    },
  );

  // The reasons as written, for a law of each kind.
  it.each([
    ["US-CA", /^Family care and medical leave: 12 weeks.*from one pool/],
    ["US-CO", /^The law has a Worker earn the hours as they work/],
    ["US-DE", /^The 12 weeks are one amount a year/],
    ["US-WI", /^The state’s 6 weeks must start within 16 weeks/],
    ["CA-ON", /^The law also gives up to 27 weeks for a serious illness/],
    ["CA-QC", /^Annual leave is earned from May to April/],
    ["PK", /^Factories and larger offices owe 16 days of Sickness/],
    ["IN-RJ", /^The Act has a Worker earn a day of Annual leave for every 12/],
    ["CN-ZJ", /^A second or third child gives 188 days/],
    ["CA-YT", /^The law has a Worker earn a day of Sickness for each month/],
  ])("%s's is its own law's", (code, reason) => {
    expect(
      workarounds.find((one) => templateCode(one) === code)?.cannotHold[0],
    ).toMatch(reason);
  });
});
