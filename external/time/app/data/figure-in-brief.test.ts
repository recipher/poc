// @vitest-environment node
import { expect, it } from "vitest";

import {
  countryTemplates,
  regionTemplates,
} from "../lib/country-templates/index";
import { figureInBrief } from "./templates-page.server";

// The table's figures are cut down from the words a Policy uses, so new words
// there would fill a narrow column with a sentence. Every form it has now:
const amount = String.raw`[\d.,½⅓⅔¼¾]+\+?(h( \d+m)?| (calendar |working )?(days?|weeks?|months?))`;
const brief = new RegExp(
  `^(Not counted|No limit but the Window|By Case|No fixed amount|${amount}( in any \\d+ (months|years|weeks|days)| in 12 months from the first day taken)?(, [\\d.,½⅓⅔¼¾]+\\+? for twins)?)$`,
);

it("gives every template's figures in brief", () => {
  const long = [...countryTemplates, ...regionTemplates].flatMap(
    ({ country, region, setup }) =>
      Object.values(setup.entries)
        .filter((entry) => entry !== "none")
        .map(figureInBrief)
        .filter((figure) => !brief.test(figure))
        .map((figure) => `${region ?? country}: ${figure}`),
  );
  expect(long.join("\n")).toBe("");
});
