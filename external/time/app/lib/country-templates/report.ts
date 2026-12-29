/**
 * Writes the Country report's counts and tables from the templates (ADR
 * 0120): each part of `docs/research/country-leave.md` between
 * `<!-- templates: counts -->` and `<!-- /templates -->`, `counts` being one
 * of `reportBlocks`. The rest is written by hand. The research beside it
 * gives the Countries' names, why one isn't offered, and the law on sickness
 * in brief. For the tests and `npm run templates:report`, never a page.
 */
import { readFileSync } from "node:fs";

import { format } from "prettier";

import { type DayCount, dayCountText } from "../day-counts.ts";
import {
  byUnit,
  capAmount,
  countsDaysText,
  figureText,
  type Tier,
  type Unit,
  unlimited,
  waitingPeriodIn,
  waitingPeriodLengthText,
} from "../policies.ts";
import { rollingSpanText } from "../rolling-setting.ts";
import { americasAndPacific } from "./americas-and-pacific.ts";
import { easternEurope } from "./eastern-europe.ts";
import { middleEastAndCentralAsia } from "./middle-east-and-central-asia.ts";
import { southAndEastAsia } from "./south-and-east-asia.ts";
import type { CountryTemplate } from "./template.ts";
import { westernEurope } from "./western-europe.ts";

const research = new URL("../../../../../docs/research/", import.meta.url);

/** The report, in the platform's docs. */
export const reportFile = new URL("country-leave.md", research);

/** What the report reads of a Country's entry in the research. */
export interface Researched {
  code: string;
  country: string;
  /** `notOffered` is why the Country has no template, where it has none. */
  decided?: { notOffered?: string };
  /** `inBrief` is what the law says, for a Country whose template counts sickness. */
  sicknessLimit?: { inBrief?: { byLaw: string; over: string } };
}

/** Every Country researched, from `country-leave.json`. */
export const researchedCountries = () =>
  JSON.parse(
    readFileSync(new URL("country-leave.json", research), "utf8"),
  ) as Researched[];

/** Templates the report lists together, under a heading. */
export interface ReportGroup {
  heading: string;
  templates: readonly CountryTemplate[];
}

/** Every Country template, a group for each batch. */
export const reportGroups: readonly ReportGroup[] = [
  {
    heading: "The Americas, Oceania and South Africa",
    templates: americasAndPacific,
  },
  { heading: "Western Europe", templates: westernEurope },
  { heading: "Central and Eastern Europe", templates: easternEurope },
  {
    heading: "The Middle East, the Caucasus and Central Asia",
    templates: middleEastAndCentralAsia,
  },
  {
    heading: "South, East and Southeast Asia",
    templates: southAndEastAsia,
  },
];

/** A template with its Country's entry in the research. */
interface Row {
  template: CountryTemplate;
  entry: Researched;
}

/** What each block is written from. */
interface Report {
  groups: { heading: string; rows: Row[] }[];
  /** Every group's rows. */
  rows: Row[];
  /** Each Country with no template, and why. */
  notOffered: { country: string; why: string }[];
}

const byCountry = (one: { country: string }, other: { country: string }) =>
  one.country.localeCompare(other.country, "en");

/** `groups` with `researched`, or an error naming every Country the two don't agree on. */
function matched(
  groups: readonly ReportGroup[],
  researched: readonly Researched[],
): Report {
  const problems: string[] = [];
  const found = groups.map(({ heading, templates }) => ({
    heading,
    rows: templates
      .flatMap((template) => {
        const entry = researched.find(({ code }) => code === template.country);
        if (entry) return [{ template, entry }];
        problems.push(
          `${template.country} has a template and no entry in the research`,
        );
        return [];
      })
      .sort((one, other) => byCountry(one.entry, other.entry)),
  }));
  const rows = found
    .flatMap((group) => group.rows)
    .sort((one, other) => byCountry(one.entry, other.entry));
  const offered = new Set(rows.map(({ entry }) => entry));
  const notOffered = researched
    .flatMap((entry) => {
      const { country, decided } = entry;
      const why = decided?.notOffered;
      if (offered.has(entry)) {
        if (why) {
          problems.push(
            `${country} has a template and a \`decided.notOffered\``,
          );
        }
        return [];
      }
      if (why) return [{ country, why }];
      problems.push(
        `${country} has no template, and no \`decided.notOffered\` to say why`,
      );
      return [];
    })
    .sort(byCountry);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return { groups: found, rows, notOffered };
}

const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [head, head.map(() => "---"), ...rows]
    .map((cells) => `| ${cells.map(inCell).join(" | ")} |`)
    .join("\n");

const inCell = (text: string) => text.replaceAll("|", "\\|");

const named = (names: readonly string[]) =>
  new Intl.ListFormat("en-GB").format(names);

const noneIfEmpty = (names: readonly string[]) => names.join(", ") || "None";

const countriesOf = (rows: readonly Row[]) =>
  rows.map(({ entry }) => entry.country);

/** `unit` as the report writes it after an amount, Working days said to be. */
const unitText = (unit: Unit) =>
  byUnit(unit, {
    days: () => " Working days",
    hours: () => "",
    weeks: () => " weeks",
    calendarDays: () => " calendar days",
  });

/** An amount a year from its least to its most by Step: "14 to 35 calendar days, counting every day". */
function yearlyText(counting: {
  unit?: Unit | null | undefined;
  allowance: number;
  steps?: { list: readonly { allowance: number }[] } | null | undefined;
  dayCount?: DayCount | undefined;
}) {
  const unit = counting.unit ?? "days";
  const amounts = [
    counting.allowance,
    ...(counting.steps?.list ?? []).map(({ allowance }) => allowance),
  ];
  const least = Math.min(...amounts);
  const most = Math.max(...amounts);
  const figures =
    least === most
      ? figureText(least, unit)
      : `${figureText(least, unit)} to ${figureText(most, unit)}`;
  const days = countsDaysText({ unit, dayCount: counting.dayCount });
  return `${figures}${unitText(unit)}${days ? `, ${days}` : ""}`;
}

/** The template's Annual leave, where it's counted per Leave year, as every one's is. */
function annualOf({ setup, country }: CountryTemplate) {
  const { annual } = setup.entries;
  if (annual === "none") return undefined;
  if (annual.counting.per !== "leaveYear") {
    throw new Error(
      `${country} counts Annual leave per ${annual.counting.per}`,
    );
  }
  return annual.counting;
}

const annualText = (template: CountryTemplate) => {
  const counting = annualOf(template);
  return counting ? yearlyText(counting) : "None";
};

const carriedText = ({ cap, expiryMonths }: Tier, unit: Unit) =>
  `${cap === unlimited ? "all" : `up to ${figureText(capAmount(cap), unit)}`} carried over${
    expiryMonths === null ? "" : ` for ${expiryMonths} months`
  }`;

/** What `template` counts of sickness and after how long, if it counts it. */
function sicknessOf({ setup, country }: CountryTemplate) {
  const { sickness } = setup.entries;
  if (sickness === "none" || sickness.counting.per === "none") return undefined;
  const { counting } = sickness;
  if (counting.per === "rolling") {
    return {
      waiting: null,
      counts: `${yearlyText(counting)} ${rollingSpanText(counting)}`,
    };
  }
  if (counting.per !== "leaveYear") {
    throw new Error(`${country} counts Sickness per ${counting.per}`);
  }
  const carried = (counting.carryOver?.tiers ?? [])
    .filter(({ cap }) => capAmount(cap) > 0)
    .map((tier) => carriedText(tier, counting.unit ?? "days"));
  return {
    waiting: waitingPeriodIn(counting.waitingPeriod),
    counts: [yearlyText(counting), ...carried].join(", "),
  };
}

const gradeNames = {
  fits: "Fits",
  workaround: "Workaround",
} as const satisfies Record<CountryTemplate["grade"], string>;

/** The strongest kind of source `template` cites. */
const bestSource = ({ sources }: CountryTemplate) =>
  sources.some(({ kind }) => kind === "statute")
    ? "Statute"
    : sources.some(({ kind }) => kind === "official")
      ? "Official"
      : "Secondary";

/** Each way of counting Annual leave that the report names Countries for. */
const waysOfCounting = [
  ...(
    [
      { days: "every" },
      { days: "exceptHolidays" },
      { days: "exceptHolidaysAndRestDay", restDay: 7 },
    ] as const satisfies DayCount[]
  )
    .map(dayCountText)
    .map((text) => ({
      way: `In calendar days, counting ${text}`,
      uses: (template: CountryTemplate) => {
        const counting = annualOf(template);
        return counting && countsDaysText(counting) === `counting ${text}`;
      },
    })),
  {
    way: "The whole first year for joiners",
    uses: (template: CountryTemplate) => annualOf(template)?.wholeFirstYear,
  },
  {
    way: "Scaled above 100% for more days than the Full-time week",
    uses: (template: CountryTemplate) => annualOf(template)?.scalesUp,
  },
];

const blocks = {
  counts: ({ rows, notOffered }) => {
    const fits = rows.filter(({ template }) => template.grade === "fits");
    const none = notOffered.map(({ country }) => country);
    return `Of the ${rows.length + none.length} Countries researched, **${rows.length} have a Country template**: ${fits.length} hold the law’s main rules for a full-time Worker as they are, and ${rows.length - fits.length} only with a workaround.${
      none.length > 0
        ? ` **${none.length} ${none.length === 1 ? "isn’t" : "aren’t"} offered**: ${named(none)}.`
        : ""
    }`;
  },
  counting: ({ rows }) =>
    table(
      ["Annual leave", "Countries"],
      waysOfCounting.map(({ way, uses }) => [
        way,
        noneIfEmpty(countriesOf(rows.filter(({ template }) => uses(template)))),
      ]),
    ),
  workarounds: ({ rows }) =>
    table(
      ["Country", "What Time can’t hold, and what the template does"],
      rows
        .filter(({ template }) => template.grade === "workaround")
        .map(({ template, entry }) => [entry.country, template.cannotHold[0]!]),
    ),
  sickness: ({ rows }) => {
    const counted = rows.flatMap(({ template, entry }) => {
      const sickness = sicknessOf(template);
      if (!sickness) return [];
      const inBrief = entry.sicknessLimit?.inBrief;
      if (!inBrief) {
        throw new Error(
          `${entry.country} counts sickness, with no \`sicknessLimit.inBrief\` to say what the law gives`,
        );
      }
      const { waiting, counts } = sickness;
      return [
        [
          entry.country,
          inBrief.byLaw,
          inBrief.over,
          waiting ? waitingPeriodLengthText(waiting) : "None",
          counts,
        ],
      ];
    });
    return `**${counted.length} templates count sickness. The other ${rows.length - counted.length} record it without counting it.**\n\n${table(
      ["Country", "By law", "Over", "Waiting period", "The template counts"],
      counted,
    )}`;
  },
  "not-offered": ({ notOffered }) =>
    notOffered.map(({ country, why }) => `- **${country}**: ${why}`).join("\n"),
  "secondary-only": ({ rows }) =>
    `${noneIfEmpty(
      countriesOf(
        rows.filter(({ template }) => bestSource(template) === "Secondary"),
      ),
    )}.`,
  "every-country": ({ groups }) =>
    groups
      .map(
        ({ heading, rows }) =>
          `### ${heading}\n\n${table(
            [
              "Country",
              "Annual leave the template gives",
              "Grade",
              "Best source",
            ],
            rows.map(({ template, entry }) => [
              entry.country,
              annualText(template),
              gradeNames[template.grade],
              bestSource(template),
            ]),
          )}`,
      )
      .join("\n\n"),
} satisfies Record<string, (report: Report) => string>;

const isBlock = (name: string): name is keyof typeof blocks =>
  Object.hasOwn(blocks, name);

/** The name of every block there is to write. */
export const reportBlocks = Object.keys(blocks);

/** The names of the blocks `markdown` has. */
export const blocksIn = (markdown: string) =>
  [...markdown.matchAll(marked)].map(([, name]) => name!);

const marked = /<!-- templates: (\S+) -->[\s\S]*?<!-- \/templates -->/g;

/**
 * The report `markdown` with each of its blocks written again from `groups`
 * and `researched`, laid out as the platform's format check wants it. Refused
 * where a Country has neither a template nor a reason it isn't offered.
 */
export async function countryReport(
  markdown: string,
  groups: readonly ReportGroup[],
  researched: readonly Researched[],
): Promise<string> {
  const report = matched(groups, researched);
  return format(
    markdown.replace(marked, (_, name: string) => {
      if (!isBlock(name)) throw new Error(`nothing writes \`${name}\``);
      return `<!-- templates: ${name} -->\n\n${blocks[name](report)}\n\n<!-- /templates -->`;
    }),
    { parser: "markdown" },
  );
}
