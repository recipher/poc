/**
 * Records what each version of a Country or Region template says, in
 * `app/lib/country-templates/recorded/`, once it's written: a file a
 * template. One already recorded is never replaced, so a template that
 * changed without a new version fails here as it does in the tests.
 *
 *   npm run templates:record
 */
import { earlierTemplates } from "../app/lib/country-templates/earlier/index.ts";
import {
  countryTemplates,
  regionTemplates,
} from "../app/lib/country-templates/index.ts";
import {
  readRecorded,
  recordMissing,
  versionProblems,
} from "../app/lib/country-templates/versions.ts";

const templates = [...countryTemplates, ...regionTemplates];
const added = recordMissing([...templates, ...earlierTemplates]);
console.log(
  added.length > 0 ? `Recorded ${added.join(", ")}` : "Nothing new to record",
);
const problems = versionProblems(templates, earlierTemplates, readRecorded());
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}
