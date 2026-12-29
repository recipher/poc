// @vitest-environment node
import { describe, expect, it } from "vitest";

import { countriesWithoutTemplate } from "./countries-without-a-template.ts";
import { countryTemplates } from "./index.ts";
import { researchedCountries } from "./report.ts";

// The App's own copy of why a Country has no template says what the research
// does, which may go on to say more.

describe("the Countries without a template", () => {
  it("are those the research gives none, for its reasons", () => {
    const researched = researchedCountries().flatMap(
      ({ code, country, decided }) =>
        decided?.notOffered
          ? [{ code, name: country, why: decided.notOffered }]
          : [],
    );
    const byCode = (a: { code: string }, b: { code: string }) =>
      a.code.localeCompare(b.code);

    expect(
      [...countriesWithoutTemplate]
        .sort(byCode)
        .map(({ code, name }) => ({ code, name })),
    ).toEqual(
      researched.sort(byCode).map(({ code, name }) => ({ code, name })),
    );
    for (const { code, why } of countriesWithoutTemplate) {
      const its = researched.find((one) => one.code === code)!.why;
      expect(its.replaceAll("'", "’").startsWith(why), code).toBe(true);
    }
  });

  it("have none", () => {
    const codes = countryTemplates.map(({ country }) => country as string);
    for (const { code } of countriesWithoutTemplate) {
      expect(codes).not.toContain(code);
    }
  });
});
