// @vitest-environment node
import { expect, it } from "vitest";

import { countryTemplates, regionTemplates } from "./index.ts";

// The table of templates says once, above it, the date the law is as of. Once
// two templates differ, it needs a column for it instead
// (`app/routes/templates.tsx`).
it("is the same date for every template, as the table of them says", () => {
  expect([
    ...new Set(
      [...countryTemplates, ...regionTemplates].map(({ lawAsOf }) => lawAsOf),
    ),
  ]).toEqual(["2027-01-01"]);
});
