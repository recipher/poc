// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { denmark } from "./countries/dk.ts";
import { hongKong } from "./countries/hk.ts";
import { norway } from "./countries/no.ts";
import { saudiArabia } from "./countries/sa.ts";
import { sierraLeone } from "./countries/sl.ts";
import { unitedStates } from "./countries/us.ts";
import { templateBatches } from "./batches.ts";
// A version that stays as it is, for a Country graded as a workaround.
import { uruguay } from "./earlier/uy-1.ts";
import {
  blocksIn,
  countryReport,
  reportBlocks,
  reportFile,
  type Researched,
  researchedCountries,
} from "./report.ts";
import type { CountryTemplate } from "./template.ts";

// The Country report's counts and tables (`docs/research/country-leave.md`)
// come from the templates (ADR 0120), so the two can't disagree.

const page = (block: string) =>
  `# A report\n\nBefore.\n\n<!-- templates: ${block} -->\n\nOld.\n\n<!-- /templates -->\n\nAfter.\n`;

const inBrief = { byLaw: "What the law gives", over: "Year" };
const entries: Record<string, Researched> = {
  DK: { code: "DK", country: "Denmark" },
  HK: { code: "HK", country: "Hong Kong", sicknessLimit: { inBrief } },
  NO: { code: "NO", country: "Norway" },
  SA: { code: "SA", country: "Saudi Arabia", sicknessLimit: { inBrief } },
  SL: { code: "SL", country: "Sierra Leone" },
  US: { code: "US", country: "United States", sicknessLimit: { inBrief } },
  UY: { code: "UY", country: "Uruguay" },
};
const vatican: Researched = {
  code: "VA",
  country: "Vatican City",
  decided: { notOffered: "There is no private-sector law." },
};

async function written(
  block: string,
  templates: CountryTemplate[],
  others: Researched[] = [],
) {
  const report = await countryReport(
    page(block),
    [{ heading: "Some Countries", templates }],
    [...templates.map(({ country }) => entries[country]!), ...others],
  );
  expect(report).toMatch(/^# A report\n\nBefore\.\n/);
  expect(report).toMatch(/\nAfter\.\n$/);
  return report
    .split(/<!-- .* -->/)[1]!
    .trim()
    .replace(/ +/g, " ")
    .replace(/-{3,}/g, "---");
}

it("is as the templates have it (run `npm run templates:report` after changing one)", async () => {
  const committed = readFileSync(reportFile, "utf8");

  expect(
    await countryReport(committed, templateBatches, researchedCountries()),
  ).toBe(committed);
});

it("has every block there is to write, once", () => {
  expect(blocksIn(readFileSync(reportFile, "utf8")).sort()).toEqual(
    [...reportBlocks].sort(),
  );
});

describe("the report's blocks", () => {
  it("give every Country's annual leave, in its group and by name", async () => {
    expect(
      await written("every-country", [uruguay, unitedStates, norway, denmark]),
    ).toBe(
      `### Some Countries

| Country | Annual leave the template gives | Grade | Best source |
| --- | --- | --- | --- |
| Denmark | 25 Working days | Fits | Statute |
| Norway | 25 calendar days, counting every day except Holidays and Sundays | Fits | Statute |
| United States | None | Workaround | Statute |
| Uruguay | 20 to 32 calendar days, counting every day except Holidays and Sundays | Workaround | Statute |`,
    );
  });

  it("say so where a law gives annual leave without a figure, so it isn't counted", async () => {
    expect(await written("every-country", [sierraLeone])).toContain(
      "| Sierra Leone | Not counted | Workaround | Statute |",
    );
    expect(await written("counting", [sierraLeone])).not.toContain(
      "Sierra Leone",
    );
  });

  it("count the templates by grade, and name each Country not offered", async () => {
    expect(await written("counts", [denmark, norway, uruguay], [vatican])).toBe(
      "Of the 4 Countries researched, **3 have a Country template**: 2 hold the law’s main rules for a full-time Worker as they are, and 1 only with a workaround. **1 isn’t offered**: Vatican City.",
    );
    expect(await written("not-offered", [denmark], [vatican])).toBe(
      "- **Vatican City**: There is no private-sector law.",
    );
  });

  it("say why each workaround is one, in the template's own words", async () => {
    expect(await written("workarounds", [denmark, uruguay])).toBe(
      `| Country | What Time can’t hold, and what the template does |
| --- | --- |
| Uruguay | Annual leave is earned in one calendar year and taken in the next. Here it can be taken as soon as it’s earned, month by month, and never lapses. |`,
    );
  });

  it("say who counts sickness, with the law beside what the template counts", async () => {
    expect(
      await written("sickness", [denmark, hongKong, saudiArabia, unitedStates]),
    ).toBe(
      `**3 templates count sickness. The other 1 record it without counting it.**

| Country | By law | Over | Waiting period | The template counts |
| --- | --- | --- | --- | --- |
| Hong Kong | What the law gives | Year | None | 24 to 48 Working days, up to 120 carried over |
| Saudi Arabia | What the law gives | Year | None | 120 Working days in 12 months from the first day taken |
| United States | What the law gives | Year | None | 60 Working days in any 12 months |`,
    );
  });

  it("name the Countries that use each way of counting annual leave", async () => {
    expect(
      await written("counting", [denmark, norway, uruguay, unitedStates]),
    ).toBe(
      `| Annual leave | Countries |
| --- | --- |
| In calendar days, counting every day | None |
| In calendar days, counting every day except Holidays | None |
| In calendar days, counting every day except Holidays and Sundays | Norway, Uruguay |
| The whole first year for joiners | Norway |
| An amount for each full month of the first year for joiners | None |
| Scaled above 100% for more days than the Full-time week | None |`,
    );
  });

  it("name the Countries with nothing but secondary sources", async () => {
    const secondary: CountryTemplate = {
      ...denmark,
      sources: denmark.sources.map((one) => ({ ...one, kind: "secondary" })),
    };

    expect(await written("secondary-only", [secondary, norway])).toBe(
      "Denmark.",
    );
  });
});

describe("a report is refused", () => {
  const report = (researched: Researched[], block = "counts") =>
    countryReport(
      page(block),
      [{ heading: "Some Countries", templates: [denmark] }],
      researched,
    );
  const { DK, NO } = entries as Record<"DK" | "NO", Researched>;

  it("for a Country with neither a template nor a reason, or with both", async () => {
    await expect(report([DK, NO])).rejects.toThrow(
      "Norway has no template, and no `decided.notOffered` to say why",
    );
    await expect(
      report([{ ...DK, decided: { notOffered: "No." } }]),
    ).rejects.toThrow("Denmark has a template and a `decided.notOffered`");
  });

  it("for a template of a Country that wasn't researched", async () => {
    await expect(report([])).rejects.toThrow("DK has a template and no entry");
  });

  it("for a block nothing writes", async () => {
    await expect(report([DK], "weather")).rejects.toThrow(
      "nothing writes `weather`",
    );
  });
});
