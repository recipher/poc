/**
 * Writes the Country report's counts and tables, in the platform's
 * `docs/research/country-leave.md`, from the Country templates. Its test,
 * `app/lib/country-templates/report.test.ts`, fails while they're out of date.
 *
 *   npm run templates:report
 */
import { readFileSync, writeFileSync } from "node:fs";

import {
  countryReport,
  reportFile,
  researchedCountries,
} from "../app/lib/country-templates/report.ts";
import { templateBatches } from "../app/lib/country-templates/batches.ts";

const before = readFileSync(reportFile, "utf8");
const after = await countryReport(
  before,
  templateBatches,
  researchedCountries(),
);
writeFileSync(reportFile, after);
console.log(before === after ? "Already up to date" : "Written");
